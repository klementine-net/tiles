fn main() {
    // The app's own commands need a permission, so only a capability that names them reaches
    // them: the bundled start page's (capabilities/start-page.json), never the app's pages.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "start_again",
            "choose_data_folder",
            "open_report_form",
            "show_log",
        ]),
    ))
    .expect("the shell's build");
}
