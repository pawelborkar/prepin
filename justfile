# List all available commands
default:
    @just --list

# Run Svelte typecheck and unit tests
check:
    bun run check
    bun run test

# Start Cloudflare Pages local dev server
dev:
    bun run cf:dev

# Deploy main branch to Cloudflare Pages
prod:
    git checkout main
    git pull origin main
    bun run deploy:cf

# Start the Tauri desktop dev app
td:
    bun run tauri dev

# Clean build artifacts and start the Tauri desktop dev app
cdev:
    @just clean
    bun run tauri dev

# Start the Tauri iOS dev app
ios:
    bun run tauri ios dev

# Bundle the desktop production installer (host architecture)
build:
    bun run tauri build

# Clean old builds and bundle the universal macOS production installer
tb:
    @just clean
    bun run build:macos

# Clean frontend and Rust build directories
clean:
    rm -rf build .svelte-kit
    cd src-tauri && cargo clean

# Run cargo clippy linter on src-tauri
clippy:
    cd src-tauri && cargo clippy --all-targets --all-features -- -D warnings
