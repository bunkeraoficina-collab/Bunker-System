/// O app para PC é uma janela própria que abre o Bunker System publicado.
/// Mesmos dados, mesmas telas e o mesmo modo offline do site (service worker + banco local).
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("erro ao abrir o Bunker System");
}
