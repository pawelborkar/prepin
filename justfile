# List's all the available commands present in justfile
default:
    @just --list

# Bump major version (e.g. 0.1.0 ➔ 1.0.0)
major:
    @node scripts/bump-version.js major

# Bump minor version (e.g. 0.1.0 ➔ 0.2.0)
minor:
    @node scripts/bump-version.js minor

# Bump patch version (e.g. 0.1.0 ➔ 0.1.1)
patch:
    @node scripts/bump-version.js patch

# Downgrade major version by 1 (e.g. 1.0.0 ➔ 0.0.0)
major-down:
    @node scripts/bump-version.js major -d

# Downgrade minor version by 1 (e.g. 0.2.0 ➔ 0.1.0)
minor-down:
    @node scripts/bump-version.js minor -d

# Downgrade patch version by 1 (e.g. 0.1.1 ➔ 0.1.0)
patch-down:
    @node scripts/bump-version.js patch -d

# Bundle the official production installer (Tauri Build)
build:
    bun run tauri build

dev:
    bun run dev:cf

prod:
    git checkout main
    git pull origin main
    bun run deploy:cf
# Starts the tauri dev server serving the application for preview 
td:
    bun run tauri dev

cdev:
    @just clean
    bun run tauri dev

# Clears the old builds and bundle's the official production installer (Tauri Build)
tb:
    @just clean
    bun run build:macos

sign:
    bun run tauri signer sign ./target/universal-apple-darwin/release/bundle/macos/Nimix.app.tar.gz
    @just updater

# Clean up all development and production build directories
clean:
    rm -rf dist
    cd src-tauri/ && cargo clean

# Run cargo clippy linter on src-tauri
clippy:
    cd src-tauri && cargo clippy -- -D warnings

# Read current version from package.json
version := `node -p "require('./package.json').version"`

# Generate and update updater.json release feed for the current version
updater bundle_dir="src-tauri/target/universal-apple-darwin/release/bundle" notes="":
    bun scripts/update-updater-feed.mjs "v{{version}}" "{{bundle_dir}}" {{ if notes != "" { quote(notes) } else { "" } }}


