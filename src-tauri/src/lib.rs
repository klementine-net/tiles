//! The app is a window around the page the local server serves (http://127.0.0.1:47610), so the
//! page is the same in a browser and here. The window opens at once: on the server's page when
//! the server already answers, else on a small bundled page while this app starts the server
//! and waits for it. It never stops waiting, so an answer that comes late (a first start that
//! sets up the database, a firewall that asked about the app) still brings the page up. The
//! server it started stops when the app quits, and its database with it. Closing the window is
//! not quitting: the app stays in the tray, and the agents still reach it (background.rs).
//!
//! The window has no system title bar: the app's row of tabs is the title bar (on a Mac the
//! system's three buttons stay, over the row). So the pages may do what a title bar does and
//! nothing else (capabilities/default.json): move the window, minimise it, maximise it, close
//! it. What an agent writes into a page tile runs in a sandboxed frame inside the app's page;
//! this program's bridge is only in the window's own page, and there is nothing in it to call
//! but those four.

mod background;

use std::{
    fs::File,
    io::{ErrorKind, Read, Write},
    net::{SocketAddr, TcpStream},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    time::{Duration, Instant},
};

use tauri::{
    webview::DownloadEvent, AppHandle, Manager, RunEvent, Url, WebviewUrl, WebviewWindowBuilder,
    WindowEvent,
};
use tauri_plugin_window_state::StateFlags;

/// The app's own ports on this machine: the page, and the database beside the server (its two).
/// Fixed, because what the browser keeps (open tabs, the appearance) belongs to this address,
/// and so does the address an agent was given.
const SERVER: &str = "127.0.0.1:47610";
const PORT: &str = "47610";
const DATABASE_PORT: &str = "47611";
const DATABASE_SITE_PORT: &str = "47612";

/// What the server's page carries in its head (src/app.html), so another server on the port is
/// never mistaken for it.
const MARK: &str = "name=\"app\" content=\"tiles\"";

/// The page the window shows: the row of tabs, with a page of the app in each
/// (src/routes/desktop).
const START: &str = "/desktop";

/// How long a held connection is given before the server is started anyway. A second server
/// only fails on the port and exits, so starting one too many costs nothing.
const HELD_BEFORE_START: Duration = Duration::from_secs(2);
/// After this long without an answer the bundled page stops saying "starting". A first start
/// pushes the database's functions, which takes longer than any later one.
const PATIENCE: Duration = Duration::from_secs(40);
/// How long the server gets to stop its database before it is killed.
const STOP_PATIENCE: Duration = Duration::from_secs(12);

/// The server this app started, if it started one.
struct Server(Mutex<Option<Child>>);

/// Whether the app's page is up. Until then there is nothing to keep running: closing the
/// window of a start that hangs or failed quits.
struct Up(AtomicBool);

/// What is on the port. Every outcome of one request is exactly one of these.
enum Probe {
    /// This app's page answers.
    Ours,
    /// Something answers, and it is not this app's page.
    Other,
    /// Nothing listens there.
    Nothing,
    /// No verdict yet: the connection or the answer is held up (a firewall asking about a new
    /// binary holds the first connection; a server that is still starting answers late).
    Held,
}

fn probe() -> Probe {
    let addr: SocketAddr = SERVER.parse().expect("a socket address");
    let mut stream = match TcpStream::connect_timeout(&addr, Duration::from_millis(500)) {
        Ok(stream) => stream,
        Err(e) if e.kind() == ErrorKind::ConnectionRefused => return Probe::Nothing,
        Err(_) => return Probe::Held,
    };
    let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
    // The server only answers a request that names this machine (server/gate.ts).
    if stream.write_all(b"GET / HTTP/1.0\r\nHost: 127.0.0.1\r\n\r\n").is_err() {
        return Probe::Held;
    }
    // Bytes, not a string: a read cut in the middle of a character must not empty the answer.
    let mut page = Vec::new();
    let _ = stream.take(64 * 1024).read_to_end(&mut page);
    if page.is_empty() {
        Probe::Held
    } else if String::from_utf8_lossy(&page).contains(MARK) {
        Probe::Ours
    } else {
        Probe::Other
    }
}

fn server_url() -> Url {
    format!("http://{SERVER}{START}").parse().expect("a URL")
}

/// Where this app keeps its data and the server's log: the folder `TILES_DATA_DIR` names, else
/// the one the person chose on the start page (`chosen_file`), else `data` in the system's
/// folder for the app. A folder of its own inside the app's, because the web view keeps its
/// files beside it and both have one called `storage`.
fn data_dir(handle: &AppHandle) -> PathBuf {
    if let Some(dir) = std::env::var_os("TILES_DATA_DIR").filter(|dir| !dir.is_empty()) {
        return PathBuf::from(dir);
    }
    if let Some(dir) = chosen_file(handle)
        .and_then(|file| std::fs::read_to_string(file).ok())
        .map(|text| text.trim().to_string())
        .filter(|dir| !dir.is_empty())
    {
        return PathBuf::from(dir);
    }
    handle
        .path()
        .app_data_dir()
        .unwrap_or_else(|_| home().join(".tiles"))
        .join("data")
}

/// The file that keeps the data folder the person chose, in the system's folder for the app's
/// settings (not in the data folder: that is what may be gone).
fn chosen_file(handle: &AppHandle) -> Option<PathBuf> {
    handle.path().app_config_dir().ok().map(|dir| dir.join("data-folder"))
}

fn log_file(handle: &AppHandle) -> PathBuf {
    data_dir(handle).join("server.log")
}

/// Where the server is and which Node runs it. An installed app carries both
/// (src-tauri/tauri.bundle.conf.json, scripts/desktop-app.mjs): the app in its resources, Node
/// beside its own program. Run from a checkout (`pnpm desktop`), it is the checkout, and Node
/// is the asdf install (its shims fail outside an interactive shell), else `node` on the PATH.
/// `TILES_NODE` names another Node either way.
fn server_place(handle: &AppHandle) -> (PathBuf, String) {
    let carried = handle
        .path()
        .resource_dir()
        .map(|dir| dir.join("app"))
        .ok()
        .filter(|dir| dir.join("server").join("start.ts").exists());
    let node = std::env::var("TILES_NODE").ok().filter(|node| !node.is_empty());
    if let Some(app_dir) = carried {
        let own = std::env::current_exe()
            .ok()
            .and_then(|exe| exe.parent().map(Path::to_path_buf))
            .map(|dir| dir.join(if cfg!(windows) { "tiles-node.exe" } else { "tiles-node" }));
        let node = node
            .or_else(|| own.filter(|path| path.exists()).map(|path| path.display().to_string()))
            .unwrap_or_else(|| "node".into());
        return (app_dir, node);
    }
    let app_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..");
    let node = node.unwrap_or_else(|| {
        let asdf = home().join(".local/share/asdf/installs/nodejs/24.13.0/bin/node");
        if asdf.exists() { asdf.display().to_string() } else { "node".into() }
    });
    (app_dir, node)
}

/// `node server/start.ts` in the app's folder (the launcher: the database, its functions, then
/// the built app). What the server says goes to `server.log` beside the data.
fn start_server(app_dir: &Path, node: &str, data: &Path, log: &Path) -> Result<Child, NotStarted> {
    std::fs::create_dir_all(data).map_err(NotStarted::Folder)?;
    let out = File::create(log).map_err(NotStarted::Folder)?;
    let err = out.try_clone().map_err(NotStarted::Folder)?;
    let mut cmd = Command::new(node);
    cmd.arg("server/start.ts")
        .current_dir(app_dir)
        .env("HOST", "127.0.0.1")
        .env("PORT", PORT)
        .env("CONVEX_PORT", DATABASE_PORT)
        .env("CONVEX_SITE_PORT", DATABASE_SITE_PORT)
        .env("DATA_DIR", data)
        // What the server runs to bring the window forward for an agent (server/window.ts).
        .env("TILES_APP", std::env::current_exe().unwrap_or_default())
        .stdin(Stdio::null())
        .stdout(out)
        .stderr(err);
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        // A group of its own, so quitting reaches the server and the database it started.
        cmd.process_group(0);
    }
    #[cfg(target_os = "linux")]
    {
        use std::os::unix::process::CommandExt;
        // If the app dies without quitting (killed), the server gets SIGTERM instead of
        // lingering, and stops its database as it would on quit.
        unsafe {
            cmd.pre_exec(|| {
                libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGTERM);
                Ok(())
            });
        }
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // No console window beside the app's own (CREATE_NO_WINDOW).
        cmd.creation_flags(0x0800_0000);
    }
    cmd.spawn().map_err(NotStarted::Node)
}

/// Why the server could not be started at all.
enum NotStarted {
    /// The data folder could not be made, or the log in it written.
    Folder(std::io::Error),
    /// Node could not be run.
    Node(std::io::Error),
}

/// SIGTERM to the server's group first, so the server stops its database and both finish what
/// they are writing; SIGKILL to the group only if the server has not gone in time.
fn stop_server(mut child: Child) {
    #[cfg(unix)]
    unsafe {
        libc::kill(-(child.id() as i32), libc::SIGTERM);
    }
    let until = Instant::now() + STOP_PATIENCE;
    while Instant::now() < until {
        if let Ok(Some(_)) = child.try_wait() {
            return;
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    #[cfg(unix)]
    unsafe {
        libc::kill(-(child.id() as i32), libc::SIGKILL);
    }
    // Windows has no signal to ask with: the server and the database it started end together.
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let _ = Command::new("taskkill")
            .args(["/PID", &child.id().to_string(), "/T", "/F"])
            .creation_flags(0x0800_0000)
            .status();
    }
    let _ = child.kill();
}

fn home() -> PathBuf {
    std::env::var_os("HOME").map(PathBuf::from).unwrap_or_default()
}

/// How far starting the server got.
enum Started {
    NotYet,
    /// Node could not be run at all.
    NoNode,
    /// The data folder could not be made or written.
    NoFolder,
    Running,
}

/// Starts the server from the main thread and keeps it for the app's exit. The main thread, not
/// the helper that asks for it: Linux ties PR_SET_PDEATHSIG to the thread that started the child,
/// not to the process, so a server started from a helper gets SIGTERM the moment that helper ends.
fn start_on_main(handle: &AppHandle) -> Started {
    let (tx, rx) = std::sync::mpsc::channel();
    let (data, log) = (data_dir(handle), log_file(handle));
    let (app_dir, node) = server_place(handle);
    let _ = handle.run_on_main_thread(move || {
        let _ = tx.send(start_server(&app_dir, &node, &data, &log));
    });
    match rx.recv() {
        Ok(Ok(child)) => {
            *handle.state::<Server>().0.lock().unwrap() = Some(child);
            Started::Running
        }
        Ok(Err(NotStarted::Node(e))) => {
            eprintln!("Tiles: couldn't run Node: {e}");
            Started::NoNode
        }
        Ok(Err(NotStarted::Folder(e))) => {
            eprintln!("Tiles: couldn't use the data folder: {e}");
            Started::NoFolder
        }
        // The app is quitting: the main thread never got to it.
        Err(_) => Started::NotYet,
    }
}

/// What the server writes once the app can be opened (server/start.ts).
const OPEN_LINE: &str = "[start] open http";

/// Whether the server this app started has said that it is open. Its log is this run's alone:
/// starting the server begins the file anew.
fn said_open(log: &Path) -> bool {
    std::fs::read_to_string(log).is_ok_and(|text| text.contains(OPEN_LINE))
}

/// What the server writes while it downloads its database program, and once the program is
/// there (server/program.ts). Only a first start on a machine that never had one does.
const FETCHING_LINE: &str = "[start] fetching the database program";
const FETCHED_LINE: &str = "[start] the database program is kept";

/// Whether the server this app started is downloading its database program right now.
fn fetching(log: &Path) -> bool {
    std::fs::read_to_string(log)
        .is_ok_and(|text| text.contains(FETCHING_LINE) && !text.contains(FETCHED_LINE))
}

/// Text as a JavaScript string's inside (single quotes around it).
fn quoted(text: &str) -> String {
    text.replace('\\', "\\\\")
        .replace('\'', "\\'")
        .replace('\n', "\\n")
        .replace('\r', "\\r")
        .replace('\u{2028}', "\\u2028")
        .replace('\u{2029}', "\\u2029")
}

/// What the server has said about its start so far (its `[start]` lines, without the mark), one
/// per line, for the bundled page's log of what is going on.
fn start_lines(log: &Path) -> String {
    std::fs::read_to_string(log)
        .unwrap_or_default()
        .lines()
        .filter_map(|line| line.strip_prefix("[start] "))
        .collect::<Vec<_>>()
        .join("\n")
}

/// Runs beside the window while it shows the bundled page: starts the server when nothing is on
/// the port, tells the bundled page what is going on (fallback/index.html, `say`), and moves the
/// window to the server's page as soon as that answers.
fn bring_up(handle: AppHandle) {
    let mut began = Instant::now();
    let mut started = Started::NotYet;
    let mut log_path = log_file(&handle);
    let mut log = quoted(&log_path.display().to_string());
    loop {
        // „Try again“ or „Choose folder“ on the start page: a server that is left is stopped,
        // and the start begins anew, in the folder that may have changed.
        if handle.state::<Again>().0.swap(false, Ordering::Relaxed) {
            if let Some(child) = handle.state::<Server>().0.lock().unwrap().take() {
                stop_server(child);
            }
            started = Started::NotYet;
            began = Instant::now();
            log_path = log_file(&handle);
            log = quoted(&log_path.display().to_string());
        }
        let found = probe();
        // The page answers; or the server this app started says it is open. The second needs no
        // connection from this program, which matters where a firewall holds or refuses a new
        // program's connections: the window's own requests are the system web view's, not ours.
        let open = matches!(found, Probe::Ours)
            || (matches!(started, Started::Running) && said_open(&log_path));
        if open {
            handle.state::<Up>().0.store(true, Ordering::Relaxed);
            if let Some(window) = handle.get_webview_window("main") {
                if let Err(e) = window.navigate(server_url()) {
                    eprintln!("Tiles: couldn't open the app's page: {e}");
                }
            }
            return;
        }

        let start_now = match found {
            Probe::Nothing => true,
            Probe::Held => began.elapsed() > HELD_BEFORE_START,
            Probe::Ours | Probe::Other => false,
        };
        if start_now && matches!(started, Started::NotYet) {
            started = start_on_main(&handle);
        }

        // The server this app started has ended (no build yet, or the port went to another).
        let exited = matches!(started, Started::Running)
            && handle
                .state::<Server>()
                .0
                .lock()
                .unwrap()
                .as_mut()
                .is_some_and(|child| matches!(child.try_wait(), Ok(Some(_))));

        // One word for the bundled page, the first that applies.
        let word = if let Probe::Other = found {
            "taken"
        } else if let Started::NoNode = started {
            "no_node"
        } else if let Started::NoFolder = started {
            "no_folder"
        } else if exited {
            "exited"
        } else if matches!(started, Started::Running) && fetching(&log_path) {
            "fetching"
        } else if began.elapsed() > PATIENCE {
            "waiting"
        } else {
            "starting"
        };
        // Said on every round, not only when it changes: the page may not have loaded the first time.
        if let Some(window) = handle.get_webview_window("main") {
            // Only this run's: until the server starts, the file is the last run's.
            let lines = match started {
                Started::Running => quoted(&start_lines(&log_path)),
                _ => String::new(),
            };
            let _ = window.eval(format!("window.say && window.say('{word}', '{log}', '{lines}')"));
        }

        let pause = if began.elapsed() > Duration::from_secs(60) { 1000 } else { 200 };
        std::thread::sleep(Duration::from_millis(pause));
    }
}

/// Set by the start page's „Try again“ and „Choose folder“: the start begins anew.
struct Again(AtomicBool);

/// Whether a command comes from the bundled start page. Its capability already names only that
/// page (capabilities/start-page.json); this holds even if a capability is changed later.
fn from_start_page(webview: &tauri::Webview) -> bool {
    webview.url().is_ok_and(|url| url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost"))
}

/// The start page's „Try again“: the start stopped, and begins anew.
#[tauri::command]
fn start_again(webview: tauri::Webview) {
    if from_start_page(&webview) {
        webview.state::<Again>().0.store(true, Ordering::Relaxed);
    }
}

/// The start page's „Choose folder“: the system's folder picker, with the page's own title
/// (in the page's language). A folder chosen is kept and the start begins anew in it; true if
/// one was chosen.
#[tauri::command]
async fn choose_data_folder(webview: tauri::Webview, title: String) -> bool {
    use tauri_plugin_dialog::DialogExt;
    if !from_start_page(&webview) {
        return false;
    }
    let handle = webview.app_handle().clone();
    let Some(folder) = handle
        .dialog()
        .file()
        .set_title(title)
        .blocking_pick_folder()
        .and_then(|picked| picked.into_path().ok())
    else {
        return false;
    };
    let Some(file) = chosen_file(&handle) else {
        return false;
    };
    let kept = file
        .parent()
        .map_or(Ok(()), std::fs::create_dir_all)
        .and_then(|()| std::fs::write(&file, folder.display().to_string()));
    if let Err(e) = kept {
        eprintln!("Tiles: couldn't keep the chosen folder: {e}");
        return false;
    }
    handle.state::<Again>().0.store(true, Ordering::Relaxed);
    true
}

/// The page a problem is reported on when the app cannot send a report itself, as after a
/// start that failed (src/lib/report.ts names the same address).
const REPORT_PAGE: &str = "https://klementine.net/support";

/// The page with this app and its version named, so its form begins filled in (`reportPage` in
/// src/lib/report.ts writes the same address). A version is digits, letters, dots and hyphens;
/// anything else in one (a `+`) is written the way an address needs it. Nothing about the
/// person or the failure is in it: the log is pasted into the form, never put into an address.
fn report_page(version: &str) -> String {
    let mut named = String::new();
    for byte in version.bytes() {
        match byte {
            b'0'..=b'9' | b'A'..=b'Z' | b'a'..=b'z' | b'.' | b'-' => named.push(byte as char),
            other => named.push_str(&format!("%{other:02X}")),
        }
    }
    format!("{REPORT_PAGE}?product=tiles&version={named}")
}

/// The start page's „Report the problem“: the report page, in the person's browser. The
/// address is this file's own and the page hands in nothing, so no page can have another one
/// opened. False if the system has nothing to open it with: the page then shows the address.
#[tauri::command]
async fn open_report_form(webview: tauri::Webview) -> bool {
    use tauri_plugin_opener::OpenerExt;
    if !from_start_page(&webview) {
        return false;
    }
    let version = webview.app_handle().package_info().version.to_string();
    webview
        .opener()
        .open_url(report_page(&version), None::<&str>)
        .is_ok()
}

/// The start page's „Show the file“: this app's own log, picked out in the system's file
/// manager (on a Linux whose file manager cannot pick a file out, its folder). The file is the
/// shell's own and the page hands in nothing. False if nothing showed it: the page then shows
/// the path.
#[tauri::command]
async fn show_log(webview: tauri::Webview) -> bool {
    use tauri_plugin_opener::OpenerExt;
    if !from_start_page(&webview) {
        return false;
    }
    let log = log_file(webview.app_handle());
    webview.opener().reveal_item_in_dir(log).is_ok()
}

/// Whether the window may go to an address: this app's own pages and nothing else. Another
/// site's address is refused and nothing is opened for it, here or in the system's browser: a
/// page tile runs HTML an agent wrote, and this callback cannot tell its frame from the window.
/// (The one address the shell hands the system's browser is its own, `report_page`, on the
/// bundled start page's key.)
fn own_page(url: &Url) -> bool {
    let server = server_url();
    let bundled = url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost");
    let served = url.scheme() == server.scheme()
        && url.host_str() == server.host_str()
        && url.port_or_known_default() == server.port_or_known_default();
    let own = bundled
        || served
        || url.scheme() == "about"
        || url.scheme() == "blob"
        || url.scheme() == "data";
    if !own {
        eprintln!("Tiles: not opening {url}");
    }
    own
}

/// Where a file the app hands out is saved: the person's Downloads folder, under the name the
/// app gave it, with a number behind it when that name is taken. A tile's Download makes the
/// file in the page and asks the window to keep it; a browser would do the same by itself.
fn download_place(handle: &AppHandle, suggested: &Path) -> PathBuf {
    let dir = handle.path().download_dir().unwrap_or_else(|_| home());
    let name = suggested
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .filter(|name| !name.is_empty())
        .unwrap_or_else(|| "tile".into());
    let (stem, ext) = match name.rsplit_once('.') {
        Some((stem, ext)) if !stem.is_empty() => (stem.to_string(), format!(".{ext}")),
        _ => (name.clone(), String::new()),
    };
    let mut place = dir.join(&name);
    let mut n = 2;
    while place.exists() {
        place = dir.join(format!("{stem} ({n}){ext}"));
        n += 1;
    }
    place
}

/// For checking the window from outside while it is being built (debug builds only): the file
/// `TILES_SHELL_EVAL` names is run in the window's page whenever it changes. A file that says
/// `//quit` quits the app the way the tray's „Quit“ does.
#[cfg(debug_assertions)]
fn eval_on_change(handle: AppHandle) {
    let Some(file) = std::env::var_os("TILES_SHELL_EVAL").map(PathBuf::from) else {
        return;
    };
    std::thread::spawn(move || {
        let mut seen = None;
        loop {
            let changed = std::fs::metadata(&file).and_then(|m| m.modified()).ok();
            if changed.is_some() && changed != seen {
                seen = changed;
                let script = std::fs::read_to_string(&file).unwrap_or_default();
                if script.trim() == "//quit" {
                    handle.exit(0);
                } else if let Some(window) = handle.get_webview_window("main") {
                    let _ = window.eval(script);
                }
            }
            std::thread::sleep(Duration::from_millis(250));
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        // Opening the app again brings this window forward, on the page it names if it names
        // one: a second app would start a second server on the same data.
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            background::reveal(app, background::page_asked(&args));
        }))
        // The window reopens at the size and place it was left, and maximised if it was. The
        // plugin restores when the window is created, not when a page loads, so the move from
        // the bundled page to the server's page never moves or resizes it again. It keeps size,
        // place and maximised only. A first start has no state, so the builder's size holds.
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
                .build(),
        )
        .manage(Server(Mutex::new(None)))
        .manage(Up(AtomicBool::new(false)))
        .manage(Again(AtomicBool::new(false)))
        .plugin(tauri_plugin_dialog::init())
        // What opens the report form and shows the log, called from this file only: no page
        // gets one of its commands, and it puts no script of its own into a page.
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            start_again,
            choose_data_folder,
            open_report_form,
            show_log
        ])
        .setup(|app| {
            #[cfg(not(target_os = "macos"))]
            background::tray::put(app.handle());
            // The server's page when it already answers; else the bundled page at once, and
            // the server is brought up beside it.
            let ours = matches!(probe(), Probe::Ours);
            app.state::<Up>().0.store(ours, Ordering::Relaxed);
            let url = if ours {
                WebviewUrl::External(server_url())
            } else {
                WebviewUrl::App("index.html".into())
            };
            let window = WebviewWindowBuilder::new(app, "main", url)
                .title("Tiles")
                .inner_size(1440.0, 900.0)
                .min_inner_size(900.0, 600.0);
            // The row of tabs is the title bar. A Mac keeps its three buttons and lays the
            // page under them; elsewhere the system's bar goes and the row brings its own keys.
            #[cfg(target_os = "macos")]
            let window = window
                .title_bar_style(tauri::TitleBarStyle::Overlay)
                .hidden_title(true);
            #[cfg(not(target_os = "macos"))]
            let window = window.decorations(false);
            window
                .on_navigation(own_page)
                .on_download(|webview, event| {
                    match event {
                        DownloadEvent::Requested { destination, .. } => {
                            *destination = download_place(webview.app_handle(), destination);
                            eprintln!("Tiles: saving a download to {}", destination.display());
                        }
                        DownloadEvent::Finished { path, success, .. } => {
                            if !success {
                                eprintln!("Tiles: a download did not finish: {path:?}");
                            }
                        }
                        _ => (),
                    }
                    true
                })
                .build()?;
            if !ours {
                let handle = app.handle().clone();
                std::thread::spawn(move || bring_up(handle));
            }
            #[cfg(debug_assertions)]
            eval_on_change(app.handle().clone());
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Tiles failed to start");

    app.run(|handle, event| match event {
        // The row's own key and the system's ways to close the window all come through here.
        RunEvent::WindowEvent {
            event: WindowEvent::CloseRequested { api, .. },
            ..
        } => {
            let up = handle.state::<Up>().0.load(Ordering::Relaxed);
            if up && background::hide(handle, &data_dir(handle)) {
                api.prevent_close();
            }
        }
        // A click on the app in the Dock.
        #[cfg(target_os = "macos")]
        RunEvent::Reopen { .. } => background::reveal(handle, None),
        RunEvent::Exit => {
            if let Some(child) = handle.state::<Server>().0.lock().unwrap().take() {
                stop_server(child);
            }
        }
        _ => (),
    });
}

#[cfg(test)]
mod tests {
    use super::report_page;

    /// The same address `reportPage` writes (src/lib/report.ts): tests/report.test.ts reads
    /// these lines and compares.
    #[test]
    fn the_report_page_names_the_app_and_its_version() {
        assert_eq!(
            report_page("0.0.5"),
            "https://klementine.net/support?product=tiles&version=0.0.5"
        );
        assert_eq!(
            report_page("1.0.0-beta+7"),
            "https://klementine.net/support?product=tiles&version=1.0.0-beta%2B7"
        );
    }
}
