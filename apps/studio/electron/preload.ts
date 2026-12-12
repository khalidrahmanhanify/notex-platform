/**
 * The whole of what the window can reach outside itself. Three functions,
 * each a fixed message to the main process: no file paths, no Node.
 */

import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("notexStudio", {
  workspace: () => ipcRenderer.invoke("notex:workspace"),
  chooseWorkspace: () => ipcRenderer.invoke("notex:choose-workspace"),
  call: (method: string, args: unknown[]) => ipcRenderer.invoke("notex:call", method, args),
});
