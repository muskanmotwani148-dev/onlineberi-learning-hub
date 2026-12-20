/* Set these after deploying the Cloudflare dashboard Worker. */
window.ONLINEBERRY_API_BASE = "";
window.ONLINEBERRY_DASHBOARD_URL = "dashboard.html";
document.addEventListener("DOMContentLoaded", () => {
  const link = document.querySelector(".dashboard-link");
  if (link) link.href = window.ONLINEBERRY_DASHBOARD_URL;
});
