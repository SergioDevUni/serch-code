<img src="assets/serch/mark.svg" width="72" alt="Serch Code" />

# Serch Code

[![Latest stable T3 Code release](https://raw.githubusercontent.com/SergioDevUni/serch-code/release-status/stable.svg)](https://github.com/pingdotgg/t3code/releases/latest)
[![Latest Serch Code release](https://raw.githubusercontent.com/SergioDevUni/serch-code/release-status/windows.svg)](https://github.com/SergioDevUni/serch-code/releases/latest)
[![Stable release sync status](https://raw.githubusercontent.com/SergioDevUni/serch-code/release-status/sync.svg)](https://github.com/SergioDevUni/serch-code/releases/latest)
[![Automatic Windows updates](https://raw.githubusercontent.com/SergioDevUni/serch-code/release-status/updates.svg)](https://github.com/SergioDevUni/serch-code/actions/workflows/serch-windows.yml)

**[Download Serch Code for Windows x64](https://github.com/SergioDevUni/serch-code/releases/latest)**

Serch Code checks for **stable T3 Code releases** every six hours. GitHub’s “commits behind” count includes unreleased development work. The **Stable sync** badge shows whether the published Windows build includes the latest stable T3 Code release.

SergioDevUni maintains Serch Code as an independent, unofficial fork of [T3 Code](https://github.com/pingdotgg/t3code). Serch Code has no affiliation with or endorsement from T3 Tools.

[Release history](https://github.com/SergioDevUni/serch-code/releases) · [Build status](https://github.com/SergioDevUni/serch-code/actions/workflows/serch-windows.yml) · [Fork maintenance](docs/operations/fork-updates.md)

Serch Code adds a configurable Antigravity planner and executor, session token and cache statistics, and a DeepSeek icon for local DSH providers.

Install the Windows build from this repository once. Subsequent releases appear in the sidebar’s **Update** menu. The installer is unsigned. The official desktop updater cannot switch an existing installation to Serch Code.

Serch Code starts fresh. To copy an existing default Windows profile, close both apps and their servers, then choose **Serch Code - Import T3 Code data** from Start. Read the [import and backup notes](docs/operations/fork-updates.md#optional-local-import) first.

For development, follow [the development guide](docs/operations/00_development.md) from the `custom` branch. The `main` branch mirrors upstream.

Source code is available under the [MIT license](LICENSE). Upstream [trademarks and branding](TRADEMARK.md) remain the property of their respective owners.
