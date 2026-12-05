import { createShopCore } from "./core.js";
import initialize, * as wasm from "./wasm/shop_core.js";

try {
  await initialize();
  window.ShopCore = createShopCore(wasm);
  const script = document.createElement("script");
  script.src = "./app.js";
  script.onerror = () => {
    document.getElementById("syncStatus").textContent =
      "โหลดหน้าเว็บไม่ครบ กรุณารีเฟรช";
  };
  document.body.appendChild(script);
} catch (error) {
  console.error(error);
  document.getElementById("syncStatus").textContent =
    "โหลดระบบไม่สำเร็จ กรุณาตรวจอินเทอร์เน็ตแล้วรีเฟรช";
}
