<img src="https://raw.githubusercontent.com/dualys/kog/refs/heads/master/kognitara.png" width="250" align="right">

[Kōg](https://github.com/dualys/kog) is the local, offline-first web dashboard for [Kōgnitara](https://github.com/dualys/klm) — an autonomous cognitive engine designed to weave knowledge locally and make it accessible to the family, even without an internet connection, with the Kōgnitara's [API](https://github.com/dualys/kj), in order to can inspect the system's inner life and knowledge tree.

## Local tools

The local server exposes system-tool endpoints under `/api/` and accepts requests only from loopback clients. The Exhalis portal stores only files explicitly selected and uploaded by the user; it rejects hidden paths, path traversal, unsupported formats, files over 10 MiB, and selections over 25 MiB. Revoking a file removes its whitelist entry and stored copy. “Authorized” means available in Kido's local file area, not ingested by Kōgnitara; this repository does not currently expose a document-ingestion API.

USB management is Linux-only. It lists partitions on removable USB disks, excludes disks with system mount points, and requires a typed device name plus two confirmations before calling `umount` and an allowlisted `mkfs` command. It never invokes `sudo`; the current Kido process must already have the required permissions and the selected filesystem's formatter must be installed. Formatting permanently erases the selected partition.

The QEMU export needs `qemu-img` and `mkfs.ext4`. It creates an ext4 data disk from the selected cached Knowledge Tree branches and Kido browser cache. This `.img` is attachable as a data disk, not a bootable operating-system image. Exports are limited to 4 GiB and are automatically removed from the local server after one hour.




