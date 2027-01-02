import { Arch, Platform } from "electron-builder";

// The local Electron runtime matches the architecture of the Node installation.
export function installer(platform, arch) {
  if (platform === "darwin" && (arch === "arm64" || arch === "x64")) {
    return {
      targets: Platform.MAC.createTarget(["dmg"], Arch[arch]),
      extension: ".dmg",
      config: {
        mac: {
          category: "public.app-category.education",
          icon: "build/icon.png",
          artifactName: "NoteX-Studio-${version}-${arch}.${ext}",
          // Local builds use an ad hoc signature without an Apple developer account.
          identity: "-",
          hardenedRuntime: false,
          notarize: false,
        },
      },
    };
  }
  if (platform === "win32" && arch === "x64") {
    return {
      targets: Platform.WINDOWS.createTarget(["nsis"], Arch.x64),
      extension: ".exe",
      config: {
        win: {
          icon: "build/icon.ico",
          artifactName: "NoteX-Studio-Setup-${version}.${ext}",
        },
        nsis: {
          oneClick: false,
          perMachine: false,
          allowToChangeInstallationDirectory: true,
          createDesktopShortcut: true,
          createStartMenuShortcut: true,
          shortcutName: "NoteX Studio",
          runAfterFinish: true,
          deleteAppDataOnUninstall: false,
        },
      },
    };
  }
  throw new Error(`Cannot package Studio on ${platform}/${arch}. Use macOS (arm64 or x64) or Windows (x64).`);
}
