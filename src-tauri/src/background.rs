//! Tiles in the background. Closing the window hides it and the server goes on, so the person's
//! agents still reach their tiles; the icon in the tray opens the window again or quits. One
//! way brings the window forward (`reveal`), and three things use it: the tray, opening the app
//! a second time, and an agent whose person asked to see a tile (the server runs the app a
//! second time with `--show` and the tile's page, server/window.ts).
//!
//! The app never hides where there would be no way back: it needs an icon a person can see. A
//! Mac keeps the app in the Dock instead, which opens the window on a click, as its apps do.

use std::path::Path;

use tauri::{AppHandle, Manager, WebviewWindow};

/// What stands before the page in the arguments of a second launch that asks to show one.
pub const SHOW: &str = "--show";

/// The page a second launch asks to see: Home or one tile, and nothing else, because any
/// program of this person can start the app with any argument.
pub fn page_asked(args: &[String]) -> Option<String> {
    let at = args.iter().position(|arg| arg == SHOW)?;
    let page = args.get(at + 1)?;
    let id = page.strip_prefix("/a/").unwrap_or_default();
    let tile = !id.is_empty()
        && id.len() <= 64
        && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit());
    (page == "/" || tile).then(|| page.clone())
}

/// Brings the window forward, opened again if it was closed, and shows `page` in it: in the tab
/// that has it, else in a new one (src/routes/desktop hears the event).
pub fn reveal(app: &AppHandle, page: Option<String>) {
    let handle = app.clone();
    // A second launch is heard on a thread of its own; a window is moved from the main one.
    let _ = app.run_on_main_thread(move || {
        let Some(window) = handle.get_webview_window("main") else {
            return;
        };
        forward(&window);
        if let Some(page) = page {
            let _ = window.eval(format!(
                "window.dispatchEvent(new CustomEvent('tiles:show', {{ detail: '{page}' }}))"
            ));
        }
    });
}

#[cfg(target_os = "linux")]
fn forward(window: &WebviewWindow) {
    use gtk::prelude::*;
    let Ok(window) = window.gtk_window() else {
        return;
    };
    if window.is_active() {
        return;
    }
    // On Wayland a window may not raise itself: GNOME only says that it is ready. A window that
    // opens does come to the front, so one that stands behind others is closed and opened again.
    let maximized = window.is_maximized();
    if window.is_visible() {
        window.hide();
    }
    window.deiconify();
    window.show_all();
    if maximized {
        window.maximize();
    }
    window.present();
}

#[cfg(not(target_os = "linux"))]
fn forward(window: &WebviewWindow) {
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_focus();
}

/// Hides the window instead of closing it, and says once, the first time ever, that the app is
/// still there. Answers false where it would be out of reach: then closing the window quits.
pub fn hide(app: &AppHandle, data: &Path) -> bool {
    if !reachable(app) {
        return false;
    }
    let hidden = app.get_webview_window("main").is_some_and(|window| window.hide().is_ok());
    #[cfg(not(target_os = "macos"))]
    if hidden {
        tray::say_once(data);
    }
    #[cfg(target_os = "macos")]
    let _ = data;
    hidden
}

#[cfg(target_os = "macos")]
fn reachable(_app: &AppHandle) -> bool {
    true
}

#[cfg(not(target_os = "macos"))]
fn reachable(app: &AppHandle) -> bool {
    app.tray_by_id(tray::ID).is_some() && tray::shown()
}

#[cfg(not(target_os = "macos"))]
pub mod tray {
    use std::{
        panic::{catch_unwind, AssertUnwindSafe},
        path::Path,
    };

    use tauri::{
        menu::MenuBuilder,
        tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
        AppHandle, Manager,
    };

    pub const ID: &str = "tiles";

    /// The words this program says itself, in the system's language: German, else English.
    pub struct Words {
        pub open: &'static str,
        pub quit: &'static str,
        pub hidden_title: &'static str,
        pub hidden_body: &'static str,
    }

    pub fn words(locale: &str) -> Words {
        if locale.to_lowercase().starts_with("de") {
            Words {
                open: "Tiles öffnen",
                quit: "Tiles beenden",
                hidden_title: "Tiles läuft weiter",
                hidden_body: "Deine Agenten erreichen es weiterhin. Öffnen und beenden kannst du es über sein Symbol in der Leiste.",
            }
        } else {
            Words {
                open: "Open Tiles",
                quit: "Quit Tiles",
                hidden_title: "Tiles keeps running",
                hidden_body: "Your agents still reach it. Open it or quit it with its icon in the system tray.",
            }
        }
    }

    fn here() -> Words {
        words(&sys_locale::get_locale().unwrap_or_default())
    }

    /// Puts the icon in the tray. Without one (a Linux without the library that draws it) the
    /// app works as before, and closing its window quits it.
    pub fn put(app: &AppHandle) {
        // The library is looked up on first use, and its crate panics when it is not there.
        match catch_unwind(AssertUnwindSafe(|| build(app))) {
            Ok(Ok(())) => (),
            Ok(Err(e)) => eprintln!("Tiles: no icon in the tray: {e}"),
            Err(_) => eprintln!("Tiles: no icon in the tray: its library is missing"),
        }
    }

    fn build(app: &AppHandle) -> tauri::Result<()> {
        let words = here();
        let menu = MenuBuilder::new(app)
            .text("open", words.open)
            .separator()
            .text("quit", words.quit)
            .build()?;
        TrayIconBuilder::with_id(ID)
            .icon(tauri::include_image!("icons/32x32.png"))
            .tooltip("Tiles")
            .menu(&menu)
            // A click opens the window and the other button the menu; on Linux the tray knows
            // no clicks, only the menu.
            .show_menu_on_left_click(false)
            .on_menu_event(|app, event| match event.id().as_ref() {
                "open" => super::reveal(app, None),
                "quit" => {
                    // The server takes a moment to stop: the window does not stand there frozen.
                    if let Some(window) = app.get_webview_window("main") {
                        let _ = window.hide();
                    }
                    app.exit(0);
                }
                _ => (),
            })
            .on_tray_icon_event(|tray, event| {
                if let TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                } = event
                {
                    super::reveal(tray.app_handle(), None);
                }
            })
            .build(app)?;
        Ok(())
    }

    /// Whether the desktop shows tray icons at all. GNOME by itself does not (Ubuntu's does, with
    /// an extension), and an icon put there is accepted and never seen. Where they are shown, a
    /// program on the session's bus collects them under this name.
    #[cfg(target_os = "linux")]
    pub fn shown() -> bool {
        let ask = || -> zbus::Result<bool> {
            zbus::blocking::Connection::session()?
                .call_method(
                    Some("org.freedesktop.DBus"),
                    "/org/freedesktop/DBus",
                    Some("org.freedesktop.DBus"),
                    "NameHasOwner",
                    &"org.kde.StatusNotifierWatcher",
                )?
                .body()
                .deserialize()
        };
        ask().unwrap_or(false)
    }

    #[cfg(not(target_os = "linux"))]
    pub fn shown() -> bool {
        true
    }

    /// The first time the window is closed the system says that Tiles is still there, and how to
    /// quit it. A file beside the data remembers that it was said.
    pub fn say_once(data: &Path) {
        let said = data.join("said-it-keeps-running");
        if said.exists() || std::fs::write(&said, "").is_err() {
            return;
        }
        std::thread::spawn(|| {
            let words = here();
            let mut note = notify_rust::Notification::new();
            note.appname("Tiles").summary(words.hidden_title).body(words.hidden_body);
            #[cfg(target_os = "linux")]
            note.icon("tiles");
            #[cfg(windows)]
            note.app_id("com.simon-lund.tiles");
            if let Err(e) = note.show() {
                eprintln!("Tiles: couldn't say that it keeps running: {e}");
            }
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn asked(args: &[&str]) -> Option<String> {
        page_asked(&args.iter().map(|arg| arg.to_string()).collect::<Vec<_>>())
    }

    #[test]
    fn a_second_launch_shows_home_or_one_tile() {
        assert_eq!(asked(&["tiles", SHOW, "/"]).as_deref(), Some("/"));
        assert_eq!(asked(&["tiles", SHOW, "/a/k57abc09"]).as_deref(), Some("/a/k57abc09"));
    }

    #[test]
    fn it_shows_nothing_else() {
        let long = format!("/a/{}", "x".repeat(65));
        for page in ["", "/a/", "/a/x'+alert(1)+'", "/a/../trash", "/trash", "//evil", "https://x", &long] {
            assert_eq!(asked(&["tiles", SHOW, page]), None, "{page}");
        }
        assert_eq!(asked(&["tiles"]), None);
        assert_eq!(asked(&["tiles", SHOW]), None);
    }

    #[cfg(not(target_os = "macos"))]
    #[test]
    fn the_tray_speaks_the_systems_language() {
        assert_eq!(tray::words("de-AT").quit, "Tiles beenden");
        assert_eq!(tray::words("en-GB").quit, "Quit Tiles");
        assert_eq!(tray::words("").quit, "Quit Tiles");
    }
}
