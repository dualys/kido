<img src="https://githubusercontent.com" width="250" align="right">

# Kido (`@dualys/kido`)

**Kido** is the local, offline-first web dashboard for [Kōgnitara](https://github.com) (`klm`) — an autonomous cognitive engine designed to weave knowledge locally and make it accessible to the family, even without an internet connection. It connects to Kōgnitara's [API](https://github.com) (`kj`) and embeds a terminal session to inspect the system's inner life and knowledge tree.

## Installation & Quick Start

### 1. Install the Rust Engine & API (`klm` and `kj`)
Kido expects `klm` and `kj` to be installed and available in your system `PATH`:

```sh
cargo install kj klm
```

### 2. Install & Run Kido
Install `@dualys/kido` globally via npm and start the local server:

```sh
npm install -g @dualys/kido && kido --host
```

*(Once started, Kido opens your default browser automatically on `http://localhost:9987`. Pass `--no-open` when running as a background service).*

## Local Tools

The local server exposes system-tool endpoints under `/api/` and accepts requests only from loopback clients:

* **Knowledge Ark:** The navigation bar opens the offline wiki, research tables, terminal, and local tools. Use `Ctrl+K` for the command palette and `Alt+S` for the minimal sanctuary. In the palette, use the arrow keys to select a result, `Enter` to open it, and `Esc` to close it; `j`/`k` also navigate when a result has keyboard focus. Press `F` outside an input to toggle the constellation's full-screen view, where its HUD provides search and brain filters; `Esc` exits. The menu shows battery charge and estimated runtime when the browser supplies them. Tree, reflection, and lesson data are cached in IndexedDB. While Kido is open, queued seeds are sent to `klm study` when online; the engine's research cycle handles harvesting. Ambiguous CLI outcomes require manual inspection and are not retried automatically. Teaching/contradiction drafts remain local.
* **Lessons:** `GET /api/lessons` reads regular `.kog` and `.kogbook` files directly from `$KOGNITARA_PATH/lessons` (default `/mnt/kognitara/lessons`). Hidden files and symlinks are excluded. There is a limit of 1,000 files, 1 MiB per file and 12 MiB total.
* **Exhalis Portal:** Stores only files explicitly selected and uploaded by the user; rejects hidden paths, path traversal, unsupported formats, files over 10 MiB, and selections over 25 MiB. Revoking a file removes its whitelist entry and stored copy. *"Authorized"* means available in Kido's local file area, not yet ingested by Kōgnitara.
* **USB Management:** On Linux, lists partitions on removable USB disks, excludes disks with system mount points, and requires a typed device name plus two confirmations before calling `umount` and an allowlisted formatter. On FreeBSD, `camcontrol` and `geom` are used for read-only discovery; formatting and flashing are disabled because exclusive GEOM access cannot be guaranteed. Kido never invokes `sudo`; formatting permanently erases the selected partition.
* **QEMU Export:** Uses `qemu-img` and `mtools` (`mformat`, `mcopy`) to create a FAT32 data disk image (up to 4 GiB) from selected cached branches and browser data. Temporary exports expire after one hour. Completed exports can be saved as monthly releases under `~/.kido/local-tools/releases/`, tagged, rebuilt from their local recipe, or deleted. These images are data disks, not bootable OS images.
* **USB flash (Linux only):** A release can be written to a detected USB disk with a reported serial number after two exact device-name confirmations. Flashing erases the entire disk, unmounts its volumes and requires sufficient permissions. System disks and mounted disks that cannot be safely unmounted are rejected.
