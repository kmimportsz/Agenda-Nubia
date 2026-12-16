window.recoverNubia = function () {
  var url = new URL(location.href);
  url.searchParams.set("atualizar", Date.now());
  location.replace(url.href);
};
document.addEventListener("click", (e) => {
  if (e.target.matches("#boot button")) window.recoverNubia();
});
function bootRecovery() {
  var boot = document.getElementById("boot");
  if (boot)
    boot.innerHTML =
      'A página demorou para abrir. <button style="padding:14px">Tentar novamente</button>';
}
window.addEventListener(
  "error",
  function (event) {
    if (event.target && event.target.tagName === "SCRIPT") bootRecovery();
  },
  true,
);
window.addEventListener("vite:preloadError", bootRecovery);
setTimeout(bootRecovery, 8000);
