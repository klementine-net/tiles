// Prevents an additional console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    #[cfg(target_os = "linux")]
    {
        // WebKitGTK on NVIDIA renders a blank window through its DMA-BUF path (seen on GNOME
        // Wayland with hybrid Intel + NVIDIA graphics). Set before the webview starts; a value
        // set by the person wins.
        if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
            std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
        }
    }
    tiles_lib::run()
}
