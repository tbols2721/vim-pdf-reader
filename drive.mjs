// Request the Drive tab permission only when a reader asks for drop assistance.
// Denial still opens My Drive with its ordinary drag-and-drop and double-click flow.
export async function driveDrop(event) {
  event.preventDefault();
  $("driveHelp")?.close();
  const origin = "https://drive.google.com/*";
  let grant = false;
  try {
    grant = await chrome.permissions.request({ origins: [origin] });
  } catch {}
  const url = "https://drive.google.com/drive/my-drive";
  const tab = await chrome.tabs.create({ url });
  if (!grant) return;
  await new Promise((resolve) => {
    const finish = () => {
      clearTimeout(limit);
      chrome.tabs.onUpdated.removeListener(loaded);
      resolve();
    };
    const loaded = (id, change) => {
      if (id === tab.id && change.status === "complete") finish();
    };
    const limit = setTimeout(finish, 20000);
    chrome.tabs.onUpdated.addListener(loaded);
    chrome.tabs
      .get(tab.id)
      .then((t) => {
        if (t.status === "complete") finish();
      })
      .catch(finish);
  });
  await chrome.scripting
    .executeScript({ target: { tabId: tab.id }, files: ["drive-drop.js"] })
    .catch(() => {});
}
const $ = (id) => document.getElementById(id);
