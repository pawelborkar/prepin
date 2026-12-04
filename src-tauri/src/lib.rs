#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
	#[cfg(desktop)]
	let builder = {
		use tauri::Manager;
		tauri::Builder::default().plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
			if let Some(window) = app.get_webview_window("main") {
				let _ = window.set_focus();
			}
		}))
	};

	#[cfg(not(desktop))]
	let builder = tauri::Builder::default();

	builder
		.plugin(tauri_plugin_http::init())
		.plugin(tauri_plugin_opener::init())
		.plugin(tauri_plugin_deep_link::init())
		.setup(|app| {
			if cfg!(debug_assertions) {
				app.handle().plugin(
					tauri_plugin_log::Builder::default()
						.level(log::LevelFilter::Info)
						.build(),
				)?;
			}
			Ok(())
		})
		.run(tauri::generate_context!())
		.expect("error while running tauri application");
}
