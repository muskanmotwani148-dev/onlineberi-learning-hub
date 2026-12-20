/* Connects the learning hub to the Cloudflare dashboard Worker. */
window.ONLINEBERRY_API_BASE = "https://onlineberi-learning-hub.muskanmotwani148.workers.dev";
window.ONLINEBERRY_DASHBOARD_URL = "https://onlineberi-learning-hub.muskanmotwani148.workers.dev/dashboard.html";
document.addEventListener("DOMContentLoaded", () => {
  const link = document.querySelector(".dashboard-link");
  if (link) link.href = window.ONLINEBERRY_DASHBOARD_URL;
});
