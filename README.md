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

* **Exhalis Portal:** Stores only files explicitly selected and uploaded by the user; rejects hidden paths, path traversal, unsupported formats, files over 10 MiB, and selections over 25 MiB. Revoking a file removes its whitelist entry and stored copy. *"Authorized"* means available in Kido's local file area, not yet ingested by Kōgnitara.
* **USB Management:** Lists partitions on removable USB disks, excludes disks with system mount points, and requires a typed device name plus two confirmations before calling `umount` and an allowlisted formatter. Kido never invokes `sudo`; the current process must already have the required permissions and the selected filesystem's formatter must be installed. Formatting permanently erases the selected partition.
* **QEMU Export:** Uses `qemu-img` to create a data disk image (up to 4 GiB) from the selected cached Knowledge Tree branches and Kido browser cache. Exports are automatically removed from the local server after one hour.
