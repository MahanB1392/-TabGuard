# TabGuard

**Control which browser tabs can access the internet.**

TabGuard is a lightweight browser extension designed to help users manage internet connectivity across multiple browser tabs and windows.

Instead of closing tabs or disconnecting your entire browser, TabGuard allows you to select specific tabs and control their network access while keeping other tabs available.

---

## ✨ Features

- **Selective Connectivity Control:** Restrict internet access for selected tabs while leaving other tabs unaffected.
- **Multi-Window Support:** Manage tabs across multiple browser windows.
- **Simple Interface:** Control tab connectivity through an easy-to-use popup.
- **Lightweight:** Designed to provide essential functionality without unnecessary complexity.
- **Manifest V3:** Built using the modern Chrome Extension architecture.
- **Tab Management:** Select and manage multiple tabs from one interface.

---

## 🎯 Why TabGuard?

Sometimes you need to keep several browser tabs open but don't want all of them accessing the internet.

For example:
- You want to temporarily stop background activity in specific tabs.
- You want selected tabs to remain inactive while continuing to use other tabs.
- You have multiple browser windows and need centralized tab connectivity control.
- You want more control over which tabs can access network resources.

TabGuard aims to make this process simple and convenient.

---

## 📥 Installation

Currently, TabGuard can be installed manually using Chrome's developer mode.

### Step 1: Download the project

Clone the repository:

```bash
git clone https://github.com/MahanB1392/TabGuard.git
```

Alternatively, download the repository as a ZIP file from GitHub.

### Step 2: Open Chrome Extensions

Open the following address in Google Chrome:

```text
chrome://extensions/
```

### Step 3: Enable Developer Mode

Turn on the **Developer mode** switch in the top-right corner.

### Step 4: Load TabGuard

1. Click **Load unpacked**.
2. Select the `TabGuard` project folder containing `manifest.json`.
3. Wait for Chrome to load the extension.

TabGuard should now appear in your installed extensions.

---

## 🚀 How to Use

1. Open the TabGuard popup from the browser toolbar.
2. View the available browser tabs.
3. Select the tabs you want to manage.
4. Use the connectivity control to apply your selection.
5. Keep using your other tabs normally.

**Note:** The exact controls and available options depend on the currently implemented version of the extension.

---

## 🖥️ Compatibility

- Browser: Google Chrome and compatible Chromium-based browsers, subject to API support.
- Extension architecture: Manifest V3.
- Operating system: Windows, macOS and Linux, provided a compatible browser is available.

---

## 🔐 Permissions and Privacy

TabGuard may require browser permissions to identify tabs, manage tab selections and apply connectivity controls.

Browser permissions are used to provide the extension's functionality.

Before installing, users can review the permissions declared in `manifest.json` and inspect the source code.

---

## ❓ Frequently Asked Questions

### 1. Does TabGuard close selected tabs?

No. Its purpose is to manage connectivity without requiring you to close the selected tabs.

### 2. Can I manage tabs from multiple windows?

Yes. Multi-window tab management is one of the intended features of TabGuard.

### 3. Will unselected tabs continue working?

The intended behavior is to keep unselected tabs unaffected by connectivity restrictions applied to selected tabs.

### 4. Do I need to create an account?

No separate TabGuard account is required for the extension's basic operation.

### 5. Is TabGuard free?

Yes. TabGuard is an open-source project released under the MIT License.

### 6. Can I modify the source code?

Yes. You can use, modify and distribute the code under the terms of the MIT License.

### 7. Is TabGuard available on the Chrome Web Store?

The project can currently be installed manually through Chrome Developer Mode. A Chrome Web Store release may be considered in the future.

---

## 🛠️ Development

Contributions and improvements are welcome.

If you find a bug, have an idea, or want to improve the project:

1. Fork this repository.
2. Create a new branch.
3. Make your changes.
4. Test your changes.
5. Submit a Pull Request with a clear description.

Please include enough information to understand and reproduce reported bugs.

---

## 🐛 Bug Reports and Feature Requests

Found a problem or have an idea?

Please open a GitHub Issue:

[Report a Bug or Request a Feature](https://github.com/MahanB1392/TabGuard/issues)

When reporting a bug, include:
- A clear description of the problem.
- Steps to reproduce it.
- Your browser and operating system.
- Screenshots or error messages, if available.

---

## 📄 License

TabGuard is licensed under the **MIT License**.

You are free to use, copy, modify, merge, publish, distribute, sublicense and sell copies of the software, subject to the conditions of the license.

See the [LICENSE](LICENSE) file for details.

---

## ⭐ Support the Project

If you find TabGuard useful, consider giving the repository a star on GitHub.

Stars, feedback, bug reports and contributions help the project improve.

**GitHub Repository:**  
https://github.com/MahanB1392/TabGuard

---

*TabGuard — More control over your browser tabs.*
