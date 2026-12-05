const core = window.ShopCore;
const SUPABASE_URL = "https://ozqwbnvcayoenxabdqmz.supabase.co",
  SUPABASE_KEY = "sb_publishable_ByFed-FXpiftNskRqqzuVg_G9TB6g8M";
const seed = [
  {
    id: 1,
    name: "ตัวอย่าง: น้ำยาล้างจาน",
    detail: "ขวด 500 มล.",
    price: 35,
    img: "",
    color: [80, 145, 110],
  },
  {
    id: 2,
    name: "ตัวอย่าง: แชมพูสมุนไพร",
    detail: "ขวด 250 มล.",
    price: 89,
    img: "",
    color: [130, 100, 65],
  },
  {
    id: 3,
    name: "ตัวอย่าง: ขนมถุง",
    detail: "รสต้นตำรับ",
    price: 20,
    img: "",
    color: [210, 150, 60],
  },
];
let selectedSearchProductId = null;
let products =
  JSON.parse(localStorage.getItem("price-products") || "null") || seed;
let stream = null;
let cart = [];
let visionPipeline = null,
  visionPipelinePromise = null;
let embeddingCache = new Map();
let pendingEmbedding = null;
let cloud = null,
  cloudUser = null,
  cloudRole = null,
  cloudReady = false,
  cloudChannel = null,
  cloudEmpty = false,
  sharedLearning = new Map(),
  editingProductId = null;
let productPhotoItems = [],
  photoDraftVersion = 0,
  photosPending = 0,
  savingProduct = false;
let checkoutBusy = false,
  checkoutAttempt = null;
const debtRequests = new Map();
let debtPaymentBusy = false,
  creditAttempt = null,
  qrConfirmBusy = false;
let historyRows = [],
  historyCursor = null,
  historyBusy = false,
  historyMore = false,
  historyVersion = 0,
  historyRange = null;
let toastTimer = null,
  qrGeneratorPromise = null;
function canManage() {
  return cloudReady && (cloudRole === "owner" || cloudRole === "staff");
}
function persistProducts() {
  try {
    localStorage.setItem("price-products", JSON.stringify(products));
  } catch (error) {
    console.warn("Product cache unavailable", error);
  }
}
function save() {
  persistProducts();
  renderProducts();
  renderAdmin();
}
function syncStatus(t) {
  document.getElementById("syncStatus").textContent = t;
}
function cloudRow(p) {
  return {
    id: Number(p.id),
    name: p.name,
    detail: p.detail || "",
    price: Number(p.price),
    img: p.img || "",
    images: p.images || [],
    learned: p.learned || [],
  };
}
function localProduct(r) {
  return {
    id: Number(r.id),
    name: r.name,
    detail: r.detail || "",
    price: Number(r.price),
    img: r.img || "",
    images: r.images || [],
    learned: r.learned || [],
  };
}
async function startCloud() {
  try {
    let { createClient } =
      await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm");
    cloud = createClient(SUPABASE_URL, SUPABASE_KEY);
    let {
      data: { session },
    } = await cloud.auth.getSession();
    await handleSession(session);
    cloud.auth.onAuthStateChange((event, s) =>
      setTimeout(() => {
        handleSession(s);
        if (event === "PASSWORD_RECOVERY") openPasswordChange();
      }, 0),
    );
  } catch (e) {
    syncStatus("เชื่อมต่อข้อมูลร้านไม่ได้ กำลังแสดงข้อมูลในเครื่อง");
  }
}
function openLogin() {
  document.getElementById("loginFields").style.display = "";
  document.getElementById("passwordChange").style.display = "none";
  document.getElementById("loginModal").style.display = "flex";
  document.getElementById("loginMessage").textContent = "";
  setTimeout(() => document.getElementById("loginEmail").focus(), 0);
}
function openPasswordChange() {
  document.getElementById("loginFields").style.display = "none";
  document.getElementById("passwordChange").style.display = "";
  document.getElementById("passwordMessage").textContent = "";
  document.getElementById("loginModal").style.display = "flex";
}
function closeLogin() {
  document.getElementById("loginModal").style.display = "none";
}
async function signInPassword() {
  let email = document.getElementById("loginEmail").value.trim(),
    password = document.getElementById("loginPassword").value,
    message = document.getElementById("loginMessage");
  if (!email || !password) {
    message.textContent = "กรอกอีเมลและรหัสผ่านให้ครบ";
    return;
  }
  if (!cloud) await startCloud();
  let { error } = await cloud.auth.signInWithPassword({
    email,
    password,
  });
  if (error) {
    message.textContent = "เข้าสู่ระบบไม่สำเร็จ ตรวจสอบอีเมลและรหัสผ่าน";
    return;
  }
  closeLogin();
}
async function registerAccount() {
  let email = document.getElementById("loginEmail").value.trim(),
    password = document.getElementById("loginPassword").value,
    message = document.getElementById("loginMessage");
  if (!email || password.length < 8) {
    message.textContent = "กรอกอีเมลและตั้งรหัสผ่านอย่างน้อย 8 ตัวอักษร";
    return;
  }
  if (!cloud) await startCloud();
  let { data, error } = await cloud.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: location.href.split("#")[0] },
  });
  if (error) {
    message.textContent = "สร้างบัญชีไม่สำเร็จ: " + error.message;
    return;
  }
  message.textContent = data.session
    ? "สร้างบัญชีแล้ว กรุณาให้เจ้าของร้านเพิ่มสิทธิ์ผู้ช่วย"
    : "ส่งอีเมลยืนยันแล้ว กรุณายืนยันอีเมล จากนั้นให้เจ้าของร้านเพิ่มสิทธิ์ผู้ช่วย";
}
async function resetPassword() {
  let email = document.getElementById("loginEmail").value.trim(),
    message = document.getElementById("loginMessage");
  if (!email) {
    message.textContent = "กรอกอีเมลก่อนขอเปลี่ยนรหัสผ่าน";
    return;
  }
  if (!cloud) await startCloud();
  let { error } = await cloud.auth.resetPasswordForEmail(email, {
    redirectTo: location.href.split("#")[0],
  });
  message.textContent = error
    ? "ส่งคำขอไม่สำเร็จ: " + error.message
    : "ส่งลิงก์ตั้งรหัสผ่านไปยังอีเมลแล้ว";
}
async function changePassword() {
  let password = document.getElementById("newPassword").value,
    message = document.getElementById("passwordMessage");
  if (password.length < 8) {
    message.textContent = "รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร";
    return;
  }
  let { error } = await cloud.auth.updateUser({ password });
  if (error) {
    message.textContent = "เปลี่ยนรหัสผ่านไม่สำเร็จ: " + error.message;
    return;
  }
  document.getElementById("newPassword").value = "";
  closeLogin();
  toast("ตั้งรหัสผ่านแล้ว");
}
async function signOut() {
  if (cloud) await cloud.auth.signOut();
  await handleSession(null);
  showView("scan");
}
async function handleSession(session) {
  cloudUser = session?.user || null;
  cloudReady = false;
  cloudRole = null;
  document.getElementById("signOutBtn").style.display = cloudUser ? "" : "none";
  document.getElementById("signInBtn").style.display = cloudUser ? "none" : "";
  document.getElementById("manageTab").style.display = "none";
  document.getElementById("staffTab").style.display = "none";
  document.getElementById("debtTab").style.display = "none";
  document.getElementById("historyTab").style.display = "none";
  document.getElementById("walletTab").style.display = "none";
  document.getElementById("walletPayBtn").style.display = "none";
  document.getElementById("importLocalBtn").style.display = "none";
  if (cloudChannel) {
    await cloud.removeChannel(cloudChannel);
    cloudChannel = null;
  }
  if (cloudUser) {
    syncStatus("กำลังตรวจสิทธิ์บัญชี…");
    let { data: member, error } = await cloud
      .from("shop_members")
      .select("role")
      .eq("user_id", cloudUser.id)
      .maybeSingle();
    if (!error && member) {
      cloudRole = member.role;
      cloudReady = true;
      document.getElementById("manageTab").style.display = "";
      document.getElementById("staffTab").style.display = "";
      document.getElementById("staffManager").style.display =
        cloudRole === "owner" ? "" : "none";
      document.getElementById("debtTab").style.display = "";
      document.getElementById("historyTab").style.display = "";
      document.getElementById("walletTab").style.display = "";
      document.getElementById("walletPayBtn").style.display = "";
      if (cloudRole === "owner") await renderStaff();
    } else syncStatus(error ? "บัญชียังเชื่อมข้อมูลร้านไม่ได้" : "บัญชีนี้ยังไม่มีสิทธิ์จัดการร้าน");
  } else syncStatus("ค้นหาราคาได้เลย · ไม่ต้องเข้าสู่ระบบ");
  await loadCloudProducts();
  subscribeCloud();
}
function subscribeCloud() {
  if (!cloud) return;
  cloudChannel = cloud
    .channel("public-shop-data")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "products" },
      (payload) => applyCloudChange(payload),
    )
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "product_learning" },
      (payload) => addSharedLearning(payload.new),
    )
    .subscribe();
}
async function loadSharedLearning() {
  if (!cloud) return;
  let after = 0;
  const samples = [];
  for (;;) {
    const { data, error } = await cloud.rpc("list_learning_examples", {
      p_after_product: after,
    });
    if (error) {
      console.warn("Learning examples unavailable", error);
      return;
    }
    if (!data?.length) break;
    samples.push(...data);
    after = data.at(-1).product_id;
  }
  sharedLearning.clear();
  samples.forEach(addSharedLearning);
}
function addSharedLearning(row) {
  if (!row) return;
  let id = Number(row.product_id),
    list = sharedLearning.get(id) || [];
  if (list.some((x) => x === row.embedding)) return;
  sharedLearning.set(id, [row.embedding, ...list].slice(0, 24));
}
async function loadCloudProducts() {
  if (!cloud) return;
  let { data, error } = await cloud.from("products").select("*").order("id");
  if (error) {
    syncStatus("อ่านข้อมูลร้านไม่ได้ · ตรวจสอบการเชื่อมต่อ");
    return;
  }
  if (data.length) {
    products = data.map(localProduct);
    persistProducts();
    cloudEmpty = false;
    renderProducts();
    renderAdmin();
    if (cloudRole === "owner" && products.length)
      syncStatus("ซิงค์แล้ว · เจ้าของร้าน");
    else if (cloudRole === "staff") syncStatus("ซิงค์แล้ว · ผู้ช่วยจัดการร้าน");
    else if (!cloudUser) syncStatus("ข้อมูลร้านพร้อมใช้งาน · ไม่ต้องเข้าสู่ระบบ");
    await loadSharedLearning();
    return;
  }
  cloudEmpty = true;
  let local = products.filter((p) => !String(p.name).startsWith("ตัวอย่าง:"));
  if (cloudRole === "owner" && local.length) {
    document.getElementById("importLocalBtn").style.display = "";
    syncStatus(
      "ระบบกลางยังไม่มีสินค้า · พบข้อมูลในเครื่องนี้ " +
        local.length +
        " รายการ กดปุ่มเพื่อย้ายขึ้นระบบกลาง",
    );
  } else {
    if (!local.length) products = seed;
    renderProducts();
    renderAdmin();
    syncStatus(
      cloudRole === "owner" ? "ระบบกลางยังไม่มีสินค้า" : "ยังไม่มีสินค้าในระบบกลาง",
    );
  }
  await loadSharedLearning();
}
async function importLocalProducts() {
  if (!canManage() || cloudRole !== "owner") return;
  let local = products.filter((p) => !String(p.name).startsWith("ตัวอย่าง:"));
  if (!local.length) {
    toast("ไม่พบสินค้าในเครื่องนี้");
    return;
  }
  let { error } = await cloud.from("products").upsert(local.map(cloudRow));
  if (error) {
    toast("ย้ายข้อมูลไม่สำเร็จ: " + error.message);
    return;
  }
  document.getElementById("importLocalBtn").style.display = "none";
  await loadCloudProducts();
  toast("ย้ายสินค้า " + local.length + " รายการขึ้นระบบกลางแล้ว");
}

function applyCloudChange(payload) {
  if (payload.eventType === "DELETE")
    products = products.filter((p) => Number(p.id) !== Number(payload.old.id));
  else {
    let next = localProduct(payload.new),
      i = products.findIndex((p) => Number(p.id) === next.id);
    if (i < 0) products.push(next);
    else products[i] = next;
  }
  persistProducts();
  renderProducts();
  renderAdmin();
}
function toggleMenu() {
  document.getElementById("menuPanel").classList.toggle("open");
}
document.addEventListener("click", (e) => {
  let w = document.querySelector(".menu-wrap");
  if (w && !w.contains(e.target))
    document.getElementById("menuPanel").classList.remove("open");
});
function showView(v) {
  if (
    (v === "manage" || v === "debts" || v === "history" || v === "wallet") &&
    !canManage()
  ) {
    toast("เข้าสู่ระบบด้วยบัญชีเจ้าของร้านหรือผู้ช่วยก่อน");
    openLogin();
    return;
  }
  if (v === "staff" && !canManage()) {
    toast("เข้าสู่ระบบด้วยบัญชีเจ้าของร้านหรือผู้ช่วยก่อน");
    openLogin();
    return;
  }
  for (let [id, display] of [
    ["scanView", v === "scan" ? "grid" : "none"],
    ["walletView", v === "wallet" ? "block" : "none"],
    ["manageView", v === "manage" ? "block" : "none"],
    ["staffView", v === "staff" ? "block" : "none"],
    ["debtsView", v === "debts" ? "block" : "none"],
    ["historyView", v === "history" ? "block" : "none"],
  ])
    document.getElementById(id).style.display = display;
  for (let [id, on] of [
    ["manageTab", v === "manage"],
    ["staffTab", v === "staff"],
    ["debtTab", v === "debts"],
    ["historyTab", v === "history"],
    ["walletTab", v === "wallet"],
  ])
    document.getElementById(id).classList.toggle("active", on);
  document.getElementById("menuPanel").classList.remove("open");
  if (v === "manage") renderAdmin();
  if (v === "staff") renderStaff();
  if (v === "debts") loadDebts();
  if (v === "history") loadHistory();
  if (v === "wallet") loadWalletDirectory();
}
function safe(s) {
  return String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c],
  );
}
function selectSearchProduct(id) {
  selectedSearchProductId = Number(id);
  renderProducts();
}
function renderProducts() {
  let q = document
      .getElementById("search")
      .value.trim()
      .toLocaleLowerCase("th"),
    list = document.getElementById("productList");
  if (!q) {
    list.innerHTML = "";
    renderCart();
    return;
  }
  let ps = core.search(products, q);
  list.innerHTML =
    ps
      .map((p) => {
        let selected = selectedSearchProductId === Number(p.id);
        return `<div class="item ${selected ? "search-selected" : ""}" onclick="selectSearchProduct(${p.id})"><img src="${p.img || ""}" onerror="this.style.visibility='hidden'"><div class="meta"><strong>${safe(p.name)}</strong><small>${safe(p.detail || "")}</small></div><b>฿${Number(p.price).toLocaleString()}</b>${selected ? `<button class="primary search-confirm" onclick="event.stopPropagation();confirmProduct(${p.id})">ยืนยันสินค้า</button>` : ""}</div>`;
      })
      .join("") || "<small>ไม่พบสินค้าที่ค้นหา</small>";
  renderCart();
}
function renderAdmin(query) {
  let list = document.getElementById("adminList");
  if (!list) return;
  let q = String(query ?? document.getElementById("adminSearch")?.value ?? "")
      .trim()
      .toLocaleLowerCase("th"),
    matches = core.search(products, q);
  document.getElementById("count").textContent = q
    ? matches.length + " จาก " + products.length + " รายการ"
    : products.length + " รายการ";
  list.innerHTML =
    matches
      .map(
        (p) =>
          `<div class="item"><img src="${p.img || ""}" onerror="this.style.visibility='hidden'"><div class="meta"><strong>${safe(p.name)}</strong><small>${safe(p.detail || "")}</small></div><b>฿${Number(p.price).toLocaleString()}</b><div class="edit-actions"><button class="soft" onclick="editProduct(${p.id})">แก้ไข</button><button class="ghost" onclick="removeProduct(${p.id})">ลบ</button></div></div>`,
      )
      .join("") ||
    (q ? "<small>ไม่พบสินค้าที่ค้นหา</small>" : "<small>ยังไม่มีสินค้า</small>");
}
async function renderStaff() {
  if (!cloud || cloudRole !== "owner") return;
  let { data, error } = await cloud.rpc("list_shop_members");
  let box = document.getElementById("staffList");
  if (error) {
    box.innerHTML = "<small>โหลดรายชื่อผู้ช่วยไม่ได้ · ตรวจสอบการตั้งค่าฐานข้อมูล</small>";
    return;
  }
  box.innerHTML =
    (data || [])
      .filter((m) => m.role === "staff")
      .map(
        (m) =>
          `<div class="staff-row"><span>${safe(m.email || m.user_id)}</span><button class="ghost" onclick="removeHelper('${m.user_id}')">นำออก</button></div>`,
      )
      .join("") || "<small>ยังไม่มีผู้ช่วย</small>";
}
async function grantHelper() {
  if (!cloudReady || cloudRole !== "owner") return;
  let email = document.getElementById("staffEmail").value.trim().toLowerCase();
  if (!email) {
    toast("กรอกอีเมลผู้ช่วยก่อน");
    return;
  }
  let { error } = await cloud.rpc("grant_shop_helper_by_email", {
    target_email: email,
  });
  if (error) {
    toast(
      error.message.includes("not registered")
        ? "ให้ผู้ช่วยสร้างบัญชีในระบบก่อน แล้วลองเพิ่มอีกครั้ง"
        : "เพิ่มผู้ช่วยไม่สำเร็จ · ตรวจสอบอีเมลและสิทธิ์",
    );
    return;
  }
  document.getElementById("staffEmail").value = "";
  await renderStaff();
  toast("เพิ่มผู้ช่วยแล้ว");
}
async function removeHelper(userId) {
  if (!window.confirm("ยืนยันลบรายการที่เลือกหรือไม่?")) return;
  if (!cloudReady || cloudRole !== "owner") return;
  let { error } = await cloud.rpc("remove_shop_helper", {
    target_user_id: userId,
  });
  if (error) {
    toast("นำผู้ช่วยออกไม่สำเร็จ");
    return;
  }
  await renderStaff();
  toast("นำผู้ช่วยออกแล้ว");
}
function toast(message) {
  clearTimeout(toastTimer);
  const box = document.getElementById("toast");
  box.textContent = message;
  box.style.display = "block";
  toastTimer = setTimeout(() => (box.style.display = "none"), 4500);
}
function readPhoto(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("อ่านรูปไม่สำเร็จ"));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("รูปภาพไม่ถูกต้อง"));
      image.onload = () => {
        const scale = Math.min(1, 640 / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas
          .getContext("2d")
          .drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
async function handleProductPhotos(input) {
  if (savingProduct) {
    input.value = "";
    return;
  }
  const files = [...input.files];
  input.value = "";
  const version = photoDraftVersion;
  photosPending++;
  document.getElementById("saveProductBtn").disabled = true;
  try {
    const results = await Promise.allSettled(files.map(readPhoto));
    if (version !== photoDraftVersion) return;
    for (const result of results) {
      if (result.status === "fulfilled")
        productPhotoItems.push({ data: result.value });
    }
    renderProductPhotoPreview();
    if (results.some((result) => result.status === "rejected"))
      toast("อ่านบางรูปไม่ได้ กรุณาเลือกรูปนั้นอีกครั้ง");
  } finally {
    photosPending--;
    document.getElementById("saveProductBtn").disabled =
      photosPending > 0 || savingProduct;
  }
}
function renderProductPhotoPreview() {
  let box = document.getElementById("photoPreview");
  if (!box) return;
  box.innerHTML = productPhotoItems
    .map(
      (item, i) =>
        '<div class="photo-thumb"><img src="' +
        item.data +
        '" alt="รูปสินค้า ' +
        (i + 1) +
        '"><button type="button" aria-label="ลบรูปที่ ' +
        (i + 1) +
        '" onclick="removeProductPhoto(' +
        i +
        ')">ลบ</button></div>',
    )
    .join("");
}
function removeProductPhoto(index) {
  if (savingProduct) return;
  productPhotoItems.splice(index, 1);
  renderProductPhotoPreview();
}
async function addProduct() {
  if (!canManage() || savingProduct || photosPending) return;
  const name = document.getElementById("name").value.trim();
  const priceText = document.getElementById("price").value.trim();
  const price = Number(priceText);
  if (
    !name ||
    !priceText ||
    !Number.isFinite(price) ||
    price < 0 ||
    price > 9000000000 ||
    Math.abs(price * 100 - Math.round(price * 100)) > 0.00001
  ) {
    toast("กรอกชื่อและราคาให้ครบ ราคามีทศนิยมได้ไม่เกิน 2 ตำแหน่ง");
    return;
  }
  const version = photoDraftVersion;
  const wasEditing = editingProductId !== null;
  const existing = products.find((product) => product.id === editingProductId);
  const images = productPhotoItems.map((item) => item.data);
  const product = {
    ...existing,
    id: editingProductId ?? Date.now(),
    name,
    price,
    detail: document.getElementById("detail").value.trim(),
    images,
    img: images[0] || "",
  };
  savingProduct = true;
  const button = document.getElementById("saveProductBtn");
  button.disabled = true;
  try {
    const { data, error } = await cloud
      .from("products")
      .upsert(cloudRow(product))
      .select()
      .single();
    if (error || !data) throw error || new Error("ไม่ได้รับการยืนยันจากฐานข้อมูล");
    const saved = localProduct(data);
    const position = products.findIndex((item) => item.id === saved.id);
    if (position < 0) products.unshift(saved);
    else products[position] = saved;
    try {
      save();
    } catch (error) {
      console.warn("Local cache unavailable", error);
    }
    if (version === photoDraftVersion) cancelEdit(true);
    toast(wasEditing ? "ฐานข้อมูลบันทึกการแก้ไขแล้ว" : "ฐานข้อมูลบันทึกสินค้าแล้ว");
  } catch (error) {
    console.error(error);
    toast("บันทึกสินค้าไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
  } finally {
    savingProduct = false;
    button.disabled = photosPending > 0;
  }
}
function editProduct(id) {
  if (savingProduct) return;
  let p = products.find((x) => x.id === id);
  if (!p) return;
  photoDraftVersion++;
  editingProductId = id;
  document.getElementById("name").value = p.name;
  document.getElementById("price").value = p.price;
  document.getElementById("detail").value = p.detail || "";
  productPhotoItems = (p.images?.length ? p.images : p.img ? [p.img] : []).map(
    (data) => ({ data }),
  );
  renderProductPhotoPreview();
  document.getElementById("productFormTitle").textContent = "แก้ไขสินค้า";
  document.getElementById("saveProductBtn").textContent = "บันทึกการแก้ไข";
  document.getElementById("cancelEditBtn").style.display = "";
  document
    .getElementById("manageView")
    .scrollIntoView({ behavior: "smooth", block: "start" });
}
function cancelEdit(force = false) {
  if (savingProduct && !force) return;
  photoDraftVersion++;
  editingProductId = null;
  document.getElementById("name").value = "";
  document.getElementById("price").value = "";
  document.getElementById("detail").value = "";
  document.getElementById("photo").value = "";
  document.getElementById("photoCamera").value = "";
  productPhotoItems = [];
  renderProductPhotoPreview();
  document.getElementById("productFormTitle").textContent = "เพิ่มสินค้าและราคา";
  document.getElementById("saveProductBtn").textContent = "บันทึกสินค้า";
  document.getElementById("cancelEditBtn").style.display = "none";
}
async function removeProduct(id) {
  if (!window.confirm("ยืนยันลบรายการที่เลือกหรือไม่?")) return;
  if (!canManage()) {
    toast("ต้องเข้าสู่ระบบด้วยบัญชีร้านก่อน");
    return;
  }
  let { error } = await cloud.from("products").delete().eq("id", Number(id));
  if (error) {
    toast("ลบสินค้าไม่สำเร็จ · ตรวจสอบสิทธิ์และอินเทอร์เน็ต");
    return;
  }
  products = products.filter((p) => p.id !== id);
  save();
}
function showResult(id) {
  let p = products.find((x) => x.id === id);
  if (!p) return;
  let r = document.getElementById("result");
  r.style.display = "flex";
  r.innerHTML = `${p.img ? `<img src="${p.img}">` : ""}<div class="result-info"><small>ตรวจสอบสินค้าที่พบ</small><div><strong>${safe(p.name)}</strong></div><div class="price">฿${Number(p.price).toLocaleString()}</div><small>${safe(p.detail || "")}</small><div class="result-actions"><button class="primary" onclick="event.stopPropagation();confirmProduct(${p.id})">ยืนยันสินค้า</button><button class="ghost" onclick="event.stopPropagation();continueCorrection()">เลือกสินค้าที่ถูกต้องแทน</button></div></div>`;
  r.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
async function confirmProduct(id) {
  if (checkoutBusy || walletPayBusy) return;
  let p = products.find((x) => x.id === id);
  if (!p) return;
  let learned = !!pendingEmbedding,
    shared = false;
  if (learned) {
    let vector = packVector(pendingEmbedding);
    p.learned = p.learned || [];
    p.learned.push(vector);
    if (p.learned.length > 16) p.learned = p.learned.slice(-16);
    persistProducts();
    if (cloud) {
      let { error } = await cloud
        .from("product_learning")
        .insert({ product_id: Number(p.id), embedding: vector });
      if (!error || error.code === "23505") {
        addSharedLearning({ product_id: p.id, embedding: vector });
        shared = true;
      }
    }
    pendingEmbedding = null;
  }
  cart.push({
    id: p.id,
    name: p.name,
    detail: p.detail,
    price: Number(p.price),
    img: p.img,
  });
  renderCart();
  dismissResult();
  toast(
    learned
      ? shared
        ? "ยืนยันแล้ว · ตัวอย่างนี้ซิงค์ให้ทุกเครื่อง"
        : "ยืนยันแล้ว · บันทึกตัวอย่างไว้ในเครื่องนี้"
      : "ยืนยันสินค้าและเพิ่มในรายการแล้ว",
  );
}
function continueCorrection() {
  dismissResult();
  let q = document.getElementById("search");
  q.focus();
  toast(
    pendingEmbedding
      ? "ค้นหาสินค้าที่ถูกต้อง แล้วกดยืนยันเพื่อบันทึกภาพตัวอย่าง"
      : "ค้นหาสินค้าจากชื่อได้เลย",
  );
}
function dismissResult() {
  let r = document.getElementById("result");
  r.style.display = "none";
  r.innerHTML = "";
}
function renderCart() {
  let box = document.getElementById("cartItems");
  if (!box) return;
  const summary = core.cart(cart);
  const grouped = summary.items;
  box.innerHTML = grouped.length
    ? grouped
        .map(
          (p) =>
            `<div class="cart-line">${p.img ? `<img src="${p.img}" style="width:40px;height:40px;object-fit:cover;border-radius:8px">` : ""}<div class="meta"><strong>${safe(p.name)}</strong><small>฿${p.price.toLocaleString()} × ${p.qty} = ฿${p.line_total.toLocaleString()}</small></div><div class="qty-controls"><button aria-label="ลดจำนวน" onclick="adjustCartQuantity(${p.id},-1)">−</button><b>${p.qty}</b><button aria-label="เพิ่มจำนวน" onclick="adjustCartQuantity(${p.id},1)">+</button></div></div>`,
        )
        .join("")
    : '<div class="cart-empty">ยังไม่มีสินค้าที่ได้รับการยืนยัน</div>';
  document.getElementById("cartTotal").textContent =
    "฿" + summary.total.toLocaleString();
}
function removeCartItem(i) {
  if (checkoutBusy || walletPayBusy) return;
  cart.splice(i, 1);
  renderCart();
}
function adjustCartQuantity(id, delta) {
  if (checkoutBusy || walletPayBusy) return;
  if (delta < 0) {
    const index = cart.findIndex((item) => Number(item.id) === Number(id));
    if (index >= 0) cart.splice(index, 1);
  } else {
    const product = products.find((item) => Number(item.id) === Number(id));
    if (!product) {
      toast("สินค้านี้ถูกลบแล้ว กรุณาเลือกสินค้าใหม่");
      return;
    }
    cart.push({
      id: product.id,
      name: product.name,
      detail: product.detail,
      price: Number(product.price),
      img: product.img,
    });
  }
  renderCart();
}
function clearCart() {
  if (checkoutBusy || walletPayBusy) return;
  if (!cart.length) return;
  cart = [];
  renderCart();
  dismissResult();
  toast("ล้างรายการแล้ว");
}
function openPaymentChoice() {
  if (!cart.length) {
    toast("ยังไม่มีสินค้าในรายการ");
    return;
  }
  let total = Math.round(core.cart(cart).total * 100) / 100;
  document.getElementById("paymentChoiceAmount").textContent =
    "ยอดรับชำระ ฿" +
    total.toLocaleString("th-TH", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  document.getElementById("paymentChoiceModal").style.display = "flex";
}
function closePaymentChoice() {
  document.getElementById("paymentChoiceModal").style.display = "none";
}
async function chooseCartPayment(method) {
  if (method !== "cash" && method !== "qr") return;
  closePaymentChoice();
  if (method === "cash") {
    await completeCashSale();
    return;
  }
  await showCartQr();
}
async function completeCashSale(method = "cash", expectedSnapshot = null) {
  if (checkoutBusy || walletPayBusy || !cart.length) return false;
  if (!cloud) {
    toast("เชื่อมต่อฐานข้อมูลไม่ได้ กรุณาลองอีกครั้ง");
    return false;
  }
  const snapshot = JSON.stringify(cart);
  if (expectedSnapshot && snapshot !== expectedSnapshot) {
    toast("รายการสินค้าเปลี่ยน กรุณาสร้าง QR ใหม่");
    return false;
  }
  const summary = core.cart(cart);
  if (
    !checkoutAttempt ||
    checkoutAttempt.snapshot !== snapshot ||
    checkoutAttempt.method !== method
  ) {
    checkoutAttempt = { snapshot, method, requestId: newWalletRequestId() };
  }
  checkoutBusy = true;
  try {
    const { data, error } = await cloud.rpc("record_shop_sale", {
      p_request_id: checkoutAttempt.requestId,
      p_method: method,
      p_items: walletSaleItems(),
      p_expected_total: summary.total,
    });
    if (error || !data?.length) throw error || new Error("ไม่ได้รับบิลจากฐานข้อมูล");
    cart = [];
    checkoutAttempt = null;
    renderCart();
    dismissResult();
    toast("บันทึกบิล " + data[0].receipt_no + " แล้ว");
    return true;
  } catch (error) {
    console.error(error);
    toast(paymentError(error));
    return false;
  } finally {
    checkoutBusy = false;
  }
}
function openCreditForm() {
  if (checkoutBusy || walletPayBusy) return;
  if (!cart.length) {
    toast("เพิ่มสินค้าในรายการก่อน");
    return;
  }
  let total = core.cart(cart).total;
  document.getElementById("creditSummary").textContent =
    "สินค้า " + cart.length + " รายการ · รวม ฿" + total.toLocaleString();
  document.getElementById("creditName").value = "";
  document.getElementById("customerNameSuggestions").replaceChildren();
  document.getElementById("customerNameSuggestions").style.display = "none";
  document.getElementById("creditPaid").value = "0";
  const today = new Date();
  document.getElementById("creditDue").value = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");
  document.getElementById("creditPaidMethod").value = "cash";
  document.getElementById("creditModal").style.display = "flex";
}
function closeCreditForm() {
  if (checkoutBusy) return;
  document.getElementById("creditModal").style.display = "none";
}
let customerSearchTimer = null;
async function searchCustomerNames(value) {
  let q = String(value || "").trim(),
    list = document.getElementById("customerNameSuggestions");
  if (!list) return;
  clearTimeout(customerSearchTimer);
  list.replaceChildren();
  list.style.display = "none";
  if (q.length < 1 || !cloud) return;
  customerSearchTimer = setTimeout(async () => {
    try {
      let { data, error } = await cloud.rpc("search_credit_customers", {
        search_text: q,
      });
      if (error) throw error;
      if (document.getElementById("creditName")?.value.trim() !== q) return;
      for (let row of data || []) {
        let button = document.createElement("button");
        button.type = "button";
        button.className = "customer-suggestion";
        button.setAttribute("role", "option");
        button.textContent = row.customer_name;
        button.onclick = () => {
          document.getElementById("creditName").value = row.customer_name;
          list.replaceChildren();
          list.style.display = "none";
        };
        list.appendChild(button);
      }
      list.style.display = list.childElementCount ? "grid" : "none";
    } catch (e) {
      console.warn("ค้นหาชื่อลูกค้าไม่ได้", e);
    }
  }, 180);
}
async function saveCreditSale(confirmedQr = false) {
  if (checkoutBusy || walletPayBusy || !cart.length) return;
  if (!cloud) {
    toast("เชื่อมต่อฐานข้อมูลไม่ได้");
    return;
  }
  const name = document.getElementById("creditName").value.trim();
  const due = document.getElementById("creditDue").value;
  const total = core.cart(cart).total;
  const paid = Number(document.getElementById("creditPaid").value || 0);
  const method = document.getElementById("creditPaidMethod").value;
  if (!name || !due) {
    toast("กรอกชื่อลูกค้าและวันที่คาดว่าจะจ่าย");
    return;
  }
  if (!validMoney(paid) || paid > total || total <= 0) {
    toast("กรอกยอดจ่ายล่วงหน้าให้ถูกต้อง ทศนิยมไม่เกิน 2 ตำแหน่ง");
    return;
  }
  const payload = {
    p_customer_name: name,
    p_due_date: due,
    p_items: walletSaleItems(),
    p_total: total,
    p_paid: paid,
    p_method: paid > 0 ? method : "none",
  };
  const signature = JSON.stringify(payload);
  if (!creditAttempt || creditAttempt.signature !== signature)
    creditAttempt = { signature, id: newWalletRequestId() };
  if (paid > 0 && method === "qr" && !confirmedQr) {
    await openAmountQr(paid, { mode: "credit-initial", signature });
    return;
  }
  checkoutBusy = true;
  const button = document.getElementById("saveCreditBtn");
  button.disabled = true;
  try {
    const { error } = await cloud.rpc("record_credit_sale", {
      ...payload,
      p_request_id: creditAttempt.id,
    });
    if (error) throw error;
    cart = [];
    creditAttempt = null;
    renderCart();
    dismissResult();
    document.getElementById("creditModal").style.display = "none";
    toast("ฐานข้อมูลบันทึกรายการค้างแล้ว");
  } catch (error) {
    console.error(error);
    toast(paymentError(error));
  } finally {
    checkoutBusy = false;
    button.disabled = false;
  }
}
function filterDebtCustomers(value) {
  let q = String(value || "")
      .trim()
      .toLocaleLowerCase("th"),
    groups = [...document.querySelectorAll("#debtList .debt-group")],
    visible = 0;
  for (let group of groups) {
    let name = (group.dataset.customerName || "").toLocaleLowerCase("th"),
      match = !q || name.includes(q);
    group.style.display = match ? "" : "none";
    if (match) visible++;
  }
  let empty = document.getElementById("debtSearchEmpty");
  if (empty)
    empty.style.display =
      q && groups.length > 0 && visible === 0 ? "block" : "none";
}
async function loadDebts() {
  if (!canManage()) {
    toast("เข้าสู่ระบบเพื่อดูรายการค้าง");
    return;
  }
  let box = document.getElementById("debtList");
  box.innerHTML = '<div class="sub">กำลังโหลดรายการ…</div>';
  let data = [],
    error = null,
    after = 0;
  try {
    for (;;) {
      const page = await cloud.rpc("list_open_credit_sales", {
        p_after_id: after,
        p_limit: 200,
      });
      if (page.error) throw page.error;
      const rows = page.data || [];
      data.push(...rows);
      if (rows.length < 200) break;
      after = rows.at(-1).id;
    }
  } catch (failure) {
    error = failure;
  }
  if (error) {
    box.innerHTML =
      '<div class="sub">โหลดรายการไม่ได้ · อาจยังไม่ได้ติดตั้งส่วนขายเชื่อในฐานข้อมูล</div>';
    return;
  }
  const groups = core.debts(data || []);
  box.innerHTML =
    groups
      .map((g, gi) => {
        let balance = g.balance;
        return `<details class="debt-group" data-customer-name="${safe(g.name.toLocaleLowerCase("th"))}"><summary><div class="row"><strong>${safe(g.name)} · ${g.sales.length} รายการ</strong><strong class="debt-balance">ค้าง ฿${balance.toLocaleString()}</strong></div><small>ยอดรวม ฿${g.total.toLocaleString()} · จ่ายแล้ว ฿${g.paid.toLocaleString()} · แตะเพื่อดูรายละเอียด</small></summary>${
          balance > 0
            ? `<div style="padding:0 14px 12px"><div class="debt-pay group-payment"><input id="group-pay-${gi}" type="number" min="0.01" max="${balance}" step="0.01" placeholder="ยอดที่รับชำระบางส่วน"><div class="debt-pay-actions"><button class="soft" onclick="recordGroupPayment([${g.sales
                .filter((d) => Number(d.amount_paid) < Number(d.total_amount))
                .map((d) => d.id)
                .join(
                  ",",
                )}],${balance},${gi})">รับเงินสดบางส่วน</button><button class="ghost" onclick="showDebtQr([${g.sales
                .filter((d) => Number(d.amount_paid) < Number(d.total_amount))
                .map((d) => d.id)
                .join(
                  ",",
                )}],${balance},${gi},'partial')">QR บางส่วน</button></div></div><button class="soft" style="width:100%;margin-top:8px" onclick="recordFullCashPayment([${g.sales
                .filter((d) => Number(d.amount_paid) < Number(d.total_amount))
                .map((d) => d.id)
                .join(
                  ",",
                )}],${balance},${gi})">รับเงินสดทั้งหมด ฿${balance.toLocaleString()}</button><button class="primary" style="width:100%;margin-top:8px" onclick="showDebtQr([${g.sales
                .filter((d) => Number(d.amount_paid) < Number(d.total_amount))
                .map((d) => d.id)
                .join(
                  ",",
                )}],${balance},${gi},'full')">สร้าง QR ชำระทั้งหมด ฿${balance.toLocaleString()}</button></div>`
            : ""
        }<div class="debt-sales">${g.sales
          .map((d) => {
            let items = Array.isArray(d.items) ? d.items : [],
              due = Math.max(0, Number(d.total_amount) - Number(d.amount_paid));
            return `<article class="debt-sale"><div class="row"><strong>${new Date(d.created_at).toLocaleDateString("th-TH")} · นัด ${safe(d.due_date || "ไม่ระบุ")}</strong><strong>ค้าง ฿${due.toLocaleString()}</strong></div><div class="debt-items">${items.map((i, ix) => `<div class="debt-product-row"><span>${safe(i.name)} × ${Number(i.qty || 1)} = ฿${Number(i.line_total ?? Number(i.price || i.unit_price) * Number(i.qty || 1)).toLocaleString()}</span><button class="ghost" onclick="removeCreditItem('${d.id}',${ix})">ลบสินค้า</button></div>`).join("")}<br>ยอดครั้งนี้ ฿${Number(d.total_amount).toLocaleString()} · จ่ายแล้ว ฿${Number(d.amount_paid).toLocaleString()}</div>${due > 0 ? `<div class="debt-pay"><input id="pay-${d.id}" type="number" min="0.01" max="${due}" step="0.01" placeholder="ยอดที่รับชำระ"><button class="soft" onclick="recordPayment('${d.id}',${d.amount_paid},${d.total_amount})">บันทึกรับเงิน</button><button class="ghost" onclick="showSingleDebtQr('${d.id}')">สร้าง QR</button></div>` : "<small>ชำระครบแล้ว</small>"}</article>`;
          })
          .join("")}</div></details>`;
      })
      .join("") || '<div class="sub">ยังไม่มีรายการค้างชำระ</div>';
  filterDebtCustomers(
    document.getElementById("debtCustomerSearch")?.value || "",
  );
}
function historyDateRange(fromValue, toValue, now = new Date()) {
  if (!fromValue && !toValue) {
    return {
      from: new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString(),
      to: now.toISOString(),
    };
  }
  const parseDay = (value) => {
    const day = new Date(value + "T00:00:00+07:00");
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      !Number.isFinite(day.getTime()) ||
      new Date(day.getTime() + 7 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10) !== value
    )
      throw new Error("กรุณาเลือกวันที่ให้ถูกต้อง");
    return day;
  };
  const start = parseDay(fromValue || toValue);
  const end = parseDay(toValue || fromValue);
  if (end < start) throw new Error("วันที่สิ้นสุดต้องไม่น้อยกว่าวันที่เริ่มต้น");
  return {
    from: start.toISOString(),
    to: new Date(end.getTime() + 24 * 60 * 60 * 1000).toISOString(),
  };
}
function resetHistoryDate() {
  document.getElementById("historyFromDate").value = "";
  document.getElementById("historyToDate").value = "";
  return loadHistory();
}
async function loadHistory() {
  if (!canManage()) return;
  const fromDate = document.getElementById("historyFromDate").value;
  const toDate = document.getElementById("historyToDate").value;
  const hasDate = Boolean(fromDate || toDate);
  document.getElementById("historyReset").hidden = !hasDate;
  let range;
  try {
    range = historyDateRange(fromDate, toDate);
  } catch (error) {
    historyVersion++;
    historyRange = null;
    historyRows = [];
    historyMore = false;
    historyBusy = false;
    document.getElementById("historyMore").hidden = true;
    document.getElementById("historyRangeLabel").textContent = error.message;
    document.getElementById("historyList").textContent =
      "กรุณาปรับช่วงวันที่เพื่อแสดงรายการ";
    return;
  }
  historyVersion++;
  historyRange = range;
  historyRows = [];
  historyCursor = null;
  historyMore = true;
  historyBusy = false;
  const formatDay = (value) =>
    new Date(value).toLocaleDateString("th-TH", {
      timeZone: "Asia/Bangkok",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  document.getElementById("historyRangeLabel").textContent = hasDate
    ? "แสดงรายการ " +
      formatDay(range.from) +
      " ถึง " +
      formatDay(new Date(Date.parse(range.to) - 1)) +
      " · เวลาไทย"
    : "แสดงรายการย้อนหลัง 24 ชั่วโมงล่าสุด";
  document.getElementById("historyMore").hidden = true;
  document.getElementById("historyMore").disabled = false;
  document.getElementById("historyList").textContent = "กำลังโหลดประวัติ…";
  await loadMoreHistory();
}

function promptPayPayload(amount) {
  return core.promptpay("0635160908", amount);
}
async function loadQrGenerator() {
  if (window.qrcode) return;
  if (qrGeneratorPromise) return qrGeneratorPromise;
  qrGeneratorPromise = new Promise((resolve, reject) => {
    document.getElementById("qr-generator-script")?.remove();
    const script = document.createElement("script");
    script.id = "qr-generator-script";
    const timeout = setTimeout(
      () => finish(new Error("QR loading timed out")),
      15000,
    );
    function finish(error) {
      clearTimeout(timeout);
      script.onload = null;
      script.onerror = null;
      if (error) {
        script.remove();
        reject(error);
      } else resolve();
    }
    script.onload = () =>
      finish(window.qrcode ? null : new Error("Invalid QR module"));
    script.onerror = () => finish(new Error("QR module unavailable"));
    script.src = "./vendor/qrcode.js";
    document.head.appendChild(script);
  }).catch((error) => {
    qrGeneratorPromise = null;
    throw error;
  });
  return qrGeneratorPromise;
}
async function showCartQr() {
  if (!cart.length) {
    toast("ยังไม่มีสินค้าในรายการ");
    return;
  }
  const snapshot = JSON.stringify(cart);
  let amount = Math.round(core.cart(cart).total * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) {
    toast("ยอดชำระไม่ถูกต้อง");
    return;
  }
  try {
    await loadQrGenerator();
    let qr = window.qrcode(0, "M");
    qr.addData(promptPayPayload(amount));
    qr.make();
    document.getElementById("paymentQr").innerHTML = qr.createSvgTag(6, 4);
    document.getElementById("paymentQrAmount").textContent =
      "ยอดชำระ ฿" +
      amount.toLocaleString("th-TH", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    window.pendingQrPayment = {
      mode: "cart",
      amount,
      snapshot,
    };
    document.getElementById("paymentQrModal").style.display = "flex";
  } catch (e) {
    console.error(e);
    toast("สร้าง QR ไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
  }
}
async function showDebtQr(ids, balance, groupIndex, mode) {
  if (!canManage() || !ids.length) return;
  let amount =
    mode === "full"
      ? Number(balance)
      : Number(document.getElementById("group-pay-" + groupIndex)?.value);
  if (!Number.isFinite(amount) || amount <= 0 || amount > Number(balance)) {
    toast("กรอกยอดบางส่วนให้มากกว่า 0 และไม่เกินยอดค้าง");
    return;
  }
  try {
    await loadQrGenerator();
    let qr = window.qrcode(0, "M");
    qr.addData(promptPayPayload(amount));
    qr.make();
    document.getElementById("paymentQr").innerHTML = qr.createSvgTag(6, 4);
    document.getElementById("paymentQrAmount").textContent =
      "ยอดชำระ ฿" +
      amount.toLocaleString("th-TH", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    window.pendingQrPayment = {
      ids,
      balance: Number(balance),
      amount,
      groupIndex,
    };
    document.getElementById("paymentQrModal").style.display = "flex";
  } catch (e) {
    console.error(e);
    toast("สร้าง QR ไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
  }
}
function closePaymentQr() {
  document.getElementById("paymentQrModal").style.display = "none";
  window.pendingQrPayment = null;
}
async function handleQrConfirmation() {
  let p = window.pendingQrPayment;
  if (!p) return;
  if (p.mode === "wallet-topup") {
    if (!canManage()) {
      toast("เข้าสู่ระบบในฐานะเจ้าของร้านหรือผู้ช่วยก่อน");
      return;
    }
    let { data, error } = await cloud.rpc("top_up_customer_wallet", {
      p_customer_name: p.customerName,
      p_amount: p.amount,
      p_payment_method: "qr",
      p_request_id: p.requestId,
    });
    if (error) {
      toast("เติมเครดิตไม่สำเร็จ · ตรวจสอบการตั้งค่าเครดิตใน Supabase");
      return;
    }
    let result = (data || [])[0] || {};
    walletTopupRequestId = null;
    closePaymentQr();
    document.getElementById("walletTopupAmount").value = "";
    document.getElementById("walletTopupName").value =
      result.customer_name || p.customerName;
    toast(
      "ยืนยันรับ " +
        walletMoney(result.amount_received) +
        " · ชำระหนี้ " +
        walletMoney(result.debt_paid) +
        " · เติมเครดิต " +
        walletMoney(result.wallet_credit) +
        " · คงเหลือ " +
        walletMoney(result.balance),
    );
    await loadWalletDirectory();
    return;
  }
  if (p.mode === "wallet-sale") {
    await completeWalletSale(p, "qr");
    return;
  }
  if (p.mode === "cart") {
    if (await completeCashSale("qr", p.snapshot)) closePaymentQr();
    return;
  }
  let input = document.getElementById("group-pay-" + p.groupIndex);
  if (input) input.value = String(p.amount);
  let saved = await recordGroupPayment(p.ids, p.balance, p.groupIndex, "qr");
  if (saved) closePaymentQr();
}
let walletDirectoryTimer = null,
  walletTopupTimer = null,
  walletPayTimer = null,
  walletTopupBusy = false,
  walletPayBusy = false,
  selectedWalletForPayment = null,
  walletDirectoryData = [],
  walletTopupRequestId = null;
function newWalletRequestId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID)
    return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    let r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 3) | 8).toString(16);
  });
}
function walletMoney(value) {
  return (
    "฿" +
    Number(value || 0).toLocaleString("th-TH", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })
  );
}
function walletSaleTotal() {
  return core.cart(cart).total;
}
function walletSaleItems() {
  return core
    .cart(cart)
    .items.map(({ product_id, name, detail, unit_price, qty, line_total }) => ({
      product_id,
      name,
      detail: detail || "",
      unit_price,
      qty,
      line_total,
    }));
}
async function loadWalletDirectory(query) {
  if (!canManage()) return;
  let q = String(
      query ?? document.getElementById("walletDirectorySearch")?.value ?? "",
    ).trim(),
    box = document.getElementById("walletDirectory");
  if (!box) return;
  box.innerHTML = '<div class="sub">กำลังโหลดบัญชีเครดิต…</div>';
  let { data, error } = await cloud.rpc("search_customer_wallets", {
    p_search_text: q,
  });
  if (error) {
    box.innerHTML =
      '<div class="sub">โหลดบัญชีเครดิตไม่ได้ · ตรวจสอบว่ารันไฟล์ SQL เครดิตแล้ว</div>';
    return;
  }
  walletDirectoryData = data || [];
  box.replaceChildren();
  if (!walletDirectoryData.length) {
    box.innerHTML = '<div class="sub">ยังไม่มีบัญชีเครดิตลูกค้า</div>';
    return;
  }
  for (let wallet of walletDirectoryData) {
    let card = document.createElement("article");
    card.className = "debt-card";
    let row = document.createElement("div");
    row.className = "row";
    let name = document.createElement("strong");
    name.textContent = wallet.customer_name;
    let balance = document.createElement("strong");
    balance.className = "debt-balance";
    balance.textContent = walletMoney(wallet.balance);
    row.append(name, balance);
    let button = document.createElement("button");
    button.className = "soft";
    button.textContent = "เลือกเติมเครดิต";
    button.onclick = () => selectWalletTopup(wallet.customer_name);
    card.append(row, button);
    box.appendChild(card);
  }
}
function searchWalletDirectory(value) {
  clearTimeout(walletDirectoryTimer);
  walletDirectoryTimer = setTimeout(() => loadWalletDirectory(value), 180);
}
function selectWalletTopup(name) {
  walletTopupRequestId = null;
  document.getElementById("walletTopupName").value = name;
  let list = document.getElementById("walletTopupSuggestions");
  list.replaceChildren();
  list.style.display = "none";
  document.getElementById("walletTopupAmount").focus();
}
async function searchWalletTopup(value) {
  let q = String(value || "").trim(),
    list = document.getElementById("walletTopupSuggestions");
  clearTimeout(walletTopupTimer);
  list.replaceChildren();
  list.style.display = "none";
  if (q.length < 1 || !canManage()) return;
  walletTopupTimer = setTimeout(async () => {
    let { data, error } = await cloud.rpc("search_customer_wallets", {
      p_search_text: q,
    });
    if (error || document.getElementById("walletTopupName")?.value.trim() !== q)
      return;
    for (let wallet of data || []) {
      let button = document.createElement("button");
      button.type = "button";
      button.className = "customer-suggestion";
      button.textContent =
        wallet.customer_name + " · คงเหลือ " + walletMoney(wallet.balance);
      button.onclick = () => selectWalletTopup(wallet.customer_name);
      list.appendChild(button);
    }
    list.style.display = list.childElementCount ? "grid" : "none";
  }, 180);
}
async function topUpWalletCash() {
  if (qrConfirmBusy) return;
  if (!canManage()) {
    toast("เข้าสู่ระบบในฐานะเจ้าของร้านหรือผู้ช่วยก่อน");
    return;
  }
  if (walletTopupBusy) return;
  let name = document.getElementById("walletTopupName").value.trim(),
    amount = Number(document.getElementById("walletTopupAmount").value);
  if (!name || !validMoney(amount) || amount <= 0) {
    toast("กรอกชื่อลูกค้าและจำนวนเงินให้ถูกต้อง");
    return;
  }
  walletTopupBusy = true;
  let buttons = [
    ...document.querySelectorAll("#walletView .sale-actions button"),
  ];
  buttons.forEach((button) => (button.disabled = true));
  try {
    walletTopupRequestId = walletTopupRequestId || newWalletRequestId();
    let { data, error } = await cloud.rpc("top_up_customer_wallet", {
      p_customer_name: name,
      p_amount: amount,
      p_payment_method: "cash",
      p_request_id: walletTopupRequestId,
    });
    if (error) {
      toast("เติมเครดิตไม่สำเร็จ · ตรวจสอบการตั้งค่าเครดิตใน Supabase");
      return;
    }
    let result = (data || [])[0] || {};
    walletTopupRequestId = null;
    document.getElementById("walletTopupAmount").value = "";
    document.getElementById("walletTopupName").value =
      result.customer_name || name;
    toast(
      "รับเงิน " +
        walletMoney(result.amount_received) +
        " · ชำระหนี้ " +
        walletMoney(result.debt_paid) +
        " · เติมเครดิต " +
        walletMoney(result.wallet_credit) +
        " · คงเหลือ " +
        walletMoney(result.balance),
    );
    await loadWalletDirectory();
  } finally {
    walletTopupBusy = false;
    buttons.forEach((button) => (button.disabled = false));
  }
}
async function showWalletTopupQr() {
  if (walletTopupBusy) return;
  if (!canManage()) {
    toast("เข้าสู่ระบบในฐานะเจ้าของร้านหรือผู้ช่วยก่อน");
    return;
  }
  let name = document.getElementById("walletTopupName").value.trim(),
    amount = Number(document.getElementById("walletTopupAmount").value);
  if (!name || !validMoney(amount) || amount <= 0) {
    toast("กรอกชื่อลูกค้าและจำนวนเงินให้ถูกต้อง");
    return;
  }
  walletTopupBusy = true;
  try {
    await loadQrGenerator();
    let qr = window.qrcode(0, "M");
    qr.addData(promptPayPayload(amount));
    qr.make();
    document.getElementById("paymentQr").innerHTML = qr.createSvgTag(6, 4);
    document.getElementById("paymentQrAmount").textContent =
      "ยอดรับเงิน " + walletMoney(amount) + " · หักยอดค้างก่อนเติม";
    walletTopupRequestId = walletTopupRequestId || newWalletRequestId();
    window.pendingQrPayment = {
      mode: "wallet-topup",
      customerName: name,
      amount,
      requestId: walletTopupRequestId,
    };
    document.getElementById("paymentQrModal").style.display = "flex";
  } catch (e) {
    console.error(e);
    toast("สร้าง QR ไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
  } finally {
    walletTopupBusy = false;
  }
}
function openWalletPayModal() {
  if (checkoutBusy || walletPayBusy) return;
  if (!canManage()) {
    toast("เข้าสู่ระบบในฐานะเจ้าของร้านหรือผู้ช่วยเพื่อใช้เครดิต");
    openLogin();
    return;
  }
  if (!cart.length) {
    toast("ยังไม่มีสินค้าในรายการ");
    return;
  }
  selectedWalletForPayment = null;
  document.getElementById("walletPayName").value = "";
  document.getElementById("walletPaySuggestions").replaceChildren();
  document.getElementById("walletPaySuggestions").style.display = "none";
  document.getElementById("walletPayBalance").textContent =
    "ยอดซื้อ " + walletMoney(walletSaleTotal()) + " · 1 เครดิต = ฿1";
  document.getElementById("walletPayCashBtn").disabled = true;
  document.getElementById("walletPayQrBtn").disabled = true;
  document.getElementById("walletPayQrBtn").style.display = "none";
  document.getElementById("walletPayModal").style.display = "flex";
  setTimeout(() => document.getElementById("walletPayName").focus(), 0);
}
function closeWalletPayModal() {
  document.getElementById("walletPayModal").style.display = "none";
  selectedWalletForPayment = null;
}
async function searchWalletPay(value) {
  let q = String(value || "").trim(),
    list = document.getElementById("walletPaySuggestions");
  clearTimeout(walletPayTimer);
  selectedWalletForPayment = null;
  document.getElementById("walletPayCashBtn").disabled = true;
  document.getElementById("walletPayQrBtn").disabled = true;
  document.getElementById("walletPayQrBtn").style.display = "none";
  document.getElementById("walletPayBalance").textContent =
    "ยอดซื้อ " + walletMoney(walletSaleTotal()) + " · เลือกชื่อลูกค้าจากรายการ";
  list.replaceChildren();
  list.style.display = "none";
  if (q.length < 1) return;
  walletPayTimer = setTimeout(async () => {
    let { data, error } = await cloud.rpc("search_customer_wallets", {
      p_search_text: q,
    });
    if (error || document.getElementById("walletPayName")?.value.trim() !== q)
      return;
    for (let wallet of data || []) {
      let button = document.createElement("button");
      button.type = "button";
      button.className = "customer-suggestion";
      button.textContent =
        wallet.customer_name + " · เครดิต " + walletMoney(wallet.balance);
      button.onclick = () => {
        let total = walletSaleTotal(),
          split = core.split(total, Number(wallet.balance)),
          { walletAmount, remaining } = split;
        selectedWalletForPayment = {
          customer_name: wallet.customer_name,
          balance: Number(wallet.balance),
          total,
          walletAmount,
          remaining,
          items: walletSaleItems(),
          snapshot: JSON.stringify(cart),
          requestId: newWalletRequestId(),
        };
        document.getElementById("walletPayName").value = wallet.customer_name;
        list.replaceChildren();
        list.style.display = "none";
        document.getElementById("walletPayBalance").textContent =
          "เครดิต " +
          walletMoney(walletAmount) +
          " · ยอดซื้อ " +
          walletMoney(total) +
          (remaining > 0
            ? " · ชำระเพิ่ม " + walletMoney(remaining)
            : " · ใช้เครดิตครบ");
        let cashButton = document.getElementById("walletPayCashBtn"),
          qrButton = document.getElementById("walletPayQrBtn");
        cashButton.textContent =
          remaining > 0
            ? "ใช้เครดิต " +
              walletMoney(walletAmount) +
              " + รับเงินสด " +
              walletMoney(remaining)
            : "ชำระจากเครดิต " + walletMoney(total);
        cashButton.disabled = false;
        qrButton.style.display = remaining > 0 ? "" : "none";
        qrButton.textContent =
          "ใช้เครดิต " +
          walletMoney(walletAmount) +
          " + QR " +
          walletMoney(remaining);
        qrButton.disabled = remaining <= 0;
      };
      list.appendChild(button);
    }
    list.style.display = list.childElementCount ? "grid" : "none";
  }, 180);
}
async function payWithWallet() {
  if (!canManage() || walletPayBusy || !selectedWalletForPayment) return;
  if (
    document.getElementById("walletPayName").value.trim() !==
    selectedWalletForPayment.customer_name
  ) {
    toast("เลือกชื่อลูกค้าจากรายการก่อน");
    return;
  }
  await completeWalletSale(selectedWalletForPayment, "cash");
}
async function payWalletRemainderQr() {
  if (
    !canManage() ||
    walletPayBusy ||
    !selectedWalletForPayment ||
    selectedWalletForPayment.remaining <= 0
  )
    return;
  try {
    await loadQrGenerator();
    let qr = window.qrcode(0, "M");
    qr.addData(promptPayPayload(selectedWalletForPayment.remaining));
    qr.make();
    document.getElementById("paymentQr").innerHTML = qr.createSvgTag(6, 4);
    document.getElementById("paymentQrAmount").textContent =
      "ยอด QR " +
      walletMoney(selectedWalletForPayment.remaining) +
      " · หักเครดิต " +
      walletMoney(selectedWalletForPayment.walletAmount);
    window.pendingQrPayment = {
      mode: "wallet-sale",
      ...selectedWalletForPayment,
    };
    document.getElementById("paymentQrModal").style.display = "flex";
  } catch (e) {
    console.error(e);
    toast("สร้าง QR ไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
  }
}
async function completeWalletSale(sale, remainingMethod) {
  if (!canManage() || walletPayBusy || !sale) return;
  if (checkoutBusy || sale.snapshot !== JSON.stringify(cart)) {
    toast("รายการสินค้าเปลี่ยน กรุณาเลือกเครดิตใหม่");
    return;
  }
  let method = sale.remaining > 0 ? remainingMethod : "none";
  if (sale.remaining > 0 && !["cash", "qr"].includes(method)) return;
  walletPayBusy = true;
  let cashButton = document.getElementById("walletPayCashBtn"),
    qrButton = document.getElementById("walletPayQrBtn");
  if (cashButton) cashButton.disabled = true;
  if (qrButton) qrButton.disabled = true;
  try {
    let { data, error } = await cloud.rpc("complete_customer_wallet_sale", {
      p_customer_name: sale.customer_name,
      p_total_amount: sale.total,
      p_wallet_amount: sale.walletAmount,
      p_remaining_method: method,
      p_items: sale.items,
      p_request_id: sale.requestId,
    });
    if (error) {
      toast(paymentError(error));
      return;
    }
    let result = (data || [])[0] || {},
      used = Number(result.wallet_amount ?? sale.walletAmount),
      remaining = Number(result.remaining_amount ?? sale.remaining),
      balance = Number(result.balance || 0);
    cart = [];
    renderCart();
    dismissResult();
    closeWalletPayModal();
    if (window.pendingQrPayment?.mode === "wallet-sale") closePaymentQr();
    toast(
      "ใช้เครดิต " +
        walletMoney(used) +
        (remaining > 0
          ? " · รับ " +
            (method === "qr" ? "QR " : "เงินสด ") +
            walletMoney(remaining)
          : "") +
        " · คงเหลือ " +
        walletMoney(balance),
    );
  } finally {
    walletPayBusy = false;
    if (cashButton) cashButton.disabled = !selectedWalletForPayment;
    if (qrButton) qrButton.disabled = !selectedWalletForPayment;
  }
}
async function recordFullCashPayment(ids, balance, groupIndex) {
  let input = document.getElementById("group-pay-" + groupIndex);
  if (!input) return;
  input.value = String(balance);
  await recordGroupPayment(ids, balance, groupIndex);
}
async function recordGroupPayment(ids, balance, groupIndex, method = "cash") {
  const input = document.getElementById("group-pay-" + groupIndex);
  const amount = Number(input?.value);
  return submitDebtPayment(ids, amount, method);
}
async function recordPayment(id) {
  const input = document.getElementById("pay-" + id);
  await submitDebtPayment([id], Number(input?.value), "cash");
}
async function toggleCamera() {
  if (stream) {
    stopCamera();
    return;
  }
  await startCamera();
}
async function startCamera() {
  let button = document.getElementById("cameraToggleBtn");
  if (button) button.disabled = true;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false,
    });
    document.getElementById("cameraViewport").style.display = "grid";
    let v = document.getElementById("video");
    v.srcObject = stream;
    v.style.display = "block";
    document.getElementById("placeholder").style.display = "none";
    if (button) {
      button.textContent = "ปิดกล้อง";
      button.classList.remove("primary");
      button.classList.add("ghost");
    }
    warmVisionModel();
  } catch (e) {
    toast("เปิดกล้องไม่ได้ กรุณาอนุญาตการใช้กล้องหรือเปิดผ่าน localhost/https");
  } finally {
    if (button) button.disabled = false;
  }
}
function stopCamera() {
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
  document.getElementById("video").style.display = "none";
  document.getElementById("placeholder").style.display = "block";
  document.getElementById("cameraViewport").style.display = "none";
  let button = document.getElementById("cameraToggleBtn");
  if (button) {
    button.textContent = "เปิดกล้อง";
    button.classList.remove("ghost");
    button.classList.add("primary");
  }
}
async function loadVisionModel() {
  if (visionPipeline) return visionPipeline;
  if (visionPipelinePromise) return visionPipelinePromise;
  visionPipelinePromise = (async () => {
    let status = document.getElementById("aiStatus");
    status.textContent = "กำลังเตรียม AI ครั้งแรก อาจใช้เวลาสักครู่…";
    let { pipeline } =
      await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1");
    let model = await pipeline(
      "image-feature-extraction",
      "Xenova/clip-vit-base-patch32",
      { dtype: "q8" },
    );
    visionPipeline = model;
    status.textContent = "AI พร้อมค้นหาสินค้า";
    return model;
  })().catch((error) => {
    visionPipelinePromise = null;
    throw error;
  });
  return visionPipelinePromise;
}
async function warmVisionModel() {
  try {
    await loadVisionModel();
  } catch (error) {
    console.warn(
      "AI preload failed; it will retry when an image is searched",
      error,
    );
  }
}
async function imageEmbedding(input) {
  const model = await loadVisionModel();
  const output = await model(input);
  return Array.from(core.normalize_vector(new Float32Array(output.data)));
}
async function searchByImage(input) {
  let file = input.files?.[0];
  if (!file) return;
  try {
    document.getElementById("aiStatus").textContent = "กำลังอ่านรูปภาพ…";
    let src = await new Promise((resolve, reject) => {
      let r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(file);
    });
    await processImage(src);
  } catch {
    toast("อ่านรูปไม่สำเร็จ กรุณาลองเลือกรูปใหม่");
  } finally {
    input.value = "";
  }
}

function packVector(vector) {
  const bytes = core.quantize_vector(new Float32Array(vector));
  return btoa(String.fromCharCode(...bytes));
}
function unpackVector(encoded) {
  const bytes = Uint8Array.from(atob(encoded), (letter) =>
    letter.charCodeAt(0),
  );
  return Array.from(core.decode_vector(bytes));
}
let aiCandidateMatches = [],
  selectedAiCandidateId = null;
function selectAiCandidate(id) {
  selectedAiCandidateId = Number(id);
  renderAiCandidateChoices();
}
function renderAiCandidateChoices() {
  let r = document.getElementById("result"),
    top = aiCandidateMatches;
  r.style.display = "block";
  r.innerHTML = `<div class="result-info"><strong>สินค้าที่ภาพใกล้เคียง</strong><small>แตะสินค้าที่ต้องการ แล้วกดยืนยันสินค้าเพื่อเพิ่มลงรายการ</small><div class="candidate-list">${top
    .map(({ p, s }) => {
      let selected = selectedAiCandidateId === Number(p.id);
      return `<div class="candidate ${selected ? "search-selected" : ""}" onclick="selectAiCandidate(${p.id})">${p.img ? `<img src="${p.img}">` : ""}<span><strong>${safe(p.name)}</strong><small>${safe(p.detail || "")}</small></span><b>฿${Number(p.price).toLocaleString()}</b>${selected ? `<button class="primary search-confirm" onclick="event.stopPropagation();confirmProduct(${p.id})">ยืนยันสินค้า</button>` : ""}</div>`;
    })
    .join(
      "",
    )}</div><button class="ghost" style="margin-top:8px" onclick="continueCorrection()">ค้นหาสินค้าที่ถูกต้อง</button></div>`;
  r.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
function showCandidates(scored) {
  aiCandidateMatches = scored.slice(0, 4);
  selectedAiCandidateId = null;
  renderAiCandidateChoices();
}
async function capture() {
  let v = document.getElementById("video");
  if (!stream || !v.videoWidth) {
    toast("เปิดกล้องก่อนถ่ายภาพ");
    return;
  }
  let c = document.getElementById("canvas");
  c.width = v.videoWidth;
  c.height = v.videoHeight;
  c.getContext("2d").drawImage(v, 0, 0);
  await processImage(c);
}
let imageSearchBusy = false;
function scoreImageCandidates(query, candidates, catalog = products) {
  const dimension = query.length;
  const valid = candidates.filter(
    (candidate) => candidate.vector.length === dimension,
  );
  const vectors = new Float32Array(valid.length * dimension);
  const productPositions = new Map(
    catalog.map((product, index) => [Number(product.id), index]),
  );
  const ids = new Uint32Array(valid.length);
  valid.forEach((candidate, index) => {
    vectors.set(candidate.vector, index * dimension);
    ids[index] = productPositions.get(candidate.productId);
  });
  return JSON.parse(
    core.rank_candidates(new Float32Array(query), vectors, ids),
  ).map((match) => ({ p: catalog[match.index], s: match.score }));
}
async function processImage(input) {
  if (imageSearchBusy) return;
  imageSearchBusy = true;
  const catalog = products.map((product) => ({
    ...product,
    images: [...(product.images || [])],
    learned: [...(product.learned || [])],
  }));
  try {
    let status = document.getElementById("aiStatus");
    status.textContent = "กำลังค้นหาสินค้า…";
    let query = await imageEmbedding(input),
      candidates = [];
    pendingEmbedding = query;
    for (let p of catalog) {
      let refs = p.images?.length ? p.images : p.img ? [p.img] : [];
      if (!refs.length) continue;
      for (let i = 0; i < refs.length; i++) {
        const key = await imageReferenceKey(refs[i]);
        let vector = embeddingCache.get(key) || (await readEmbedding(key));
        if (!vector) {
          vector = await imageEmbedding(refs[i]);
          await writeEmbedding(key, vector);
        }
        embeddingCache.set(key, vector);
        candidates.push({ product: p, productId: Number(p.id), vector });
      }
      let samples = [
        ...(p.learned || []),
        ...(sharedLearning.get(Number(p.id)) || []),
      ];
      for (let sample of samples) {
        try {
          candidates.push({
            product: p,
            productId: Number(p.id),
            vector: unpackVector(sample),
          });
        } catch {}
      }
    }
    if (!candidates.length) {
      status.textContent = "";
      toast("ยังไม่มีรูปสินค้าในฐานข้อมูล");
      dismissResult();
      return;
    }
    const scored = scoreImageCandidates(query, candidates, catalog).filter(
      (match) => products.some((product) => product.id === match.p.id),
    );
    if (!scored.length) {
      status.textContent = "";
      toast("ยังไม่มีรูปสินค้าในฐานข้อมูล");
      dismissResult();
      return;
    }
    if (scored[0].s < 0.18) {
      status.textContent = "";
      toast("ยังไม่พบสินค้าที่ใกล้เคียง ลองค้นหาจากชื่อ");
      dismissResult();
      return;
    }
    showCandidates(scored);
    status.textContent = "พบสินค้าที่ใกล้เคียง กรุณาตรวจสอบและยืนยัน";
  } catch (e) {
    console.error(e);
    document.getElementById("aiStatus").textContent = "";
    toast("วิเคราะห์ภาพไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองใหม่");
  } finally {
    imageSearchBusy = false;
  }
}
function exportData() {
  let a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(products, null, 2)], {
      type: "application/json",
    }),
  );
  a.download = "products-backup.json";
  a.click();
  URL.revokeObjectURL(a.href);
}
renderProducts();
renderAdmin();
renderCart();
startCloud();

async function submitDebtPayment(ids, amount, method) {
  if (
    !canManage() ||
    !ids.length ||
    !validMoney(amount) ||
    amount <= 0 ||
    debtPaymentBusy
  )
    return false;
  const key = JSON.stringify([ids.map(String).sort(), amount, method]);
  let request = debtRequests.get(key);
  if (!request) {
    request = { id: newWalletRequestId() };
    debtRequests.set(key, request);
  }
  debtPaymentBusy = true;
  document
    .querySelectorAll("#debtList button")
    .forEach((button) => (button.disabled = true));
  try {
    const { error } = await cloud.rpc("receive_credit_payment", {
      p_sale_ids: ids,
      p_amount: amount,
      p_method: method,
      p_request_id: request.id,
    });
    if (error) throw error;
    try {
      await loadDebts();
    } finally {
      debtRequests.delete(key);
    }
    toast("ฐานข้อมูลบันทึกรับชำระแล้ว");
    return true;
  } catch (error) {
    console.error(error);
    toast(paymentError(error));
    return false;
  } finally {
    debtPaymentBusy = false;
    document
      .querySelectorAll("#debtList button")
      .forEach((button) => (button.disabled = false));
  }
}
async function removeCreditItem(id, index) {
  if (!window.confirm("ยืนยันลบรายการที่เลือกหรือไม่?")) return;
  if (!canManage()) return;
  const { error } = await cloud.rpc("remove_credit_sale_item", {
    target_sale_id: id,
    target_item_index: index,
  });
  if (error) {
    toast("ลบไม่ได้ ยอดใหม่ต้องไม่น้อยกว่ายอดที่จ่ายแล้ว และต้องเหลือสินค้าในบิล");
    return;
  }
  await loadDebts();
  toast("ลบสินค้าที่เลือกแล้ว");
}

function validMoney(amount) {
  return (
    Number.isFinite(amount) &&
    amount >= 0 &&
    amount <= 1000000 &&
    Math.abs(amount * 100 - Math.round(amount * 100)) < 0.00001
  );
}
function paymentError(error) {
  const message = String(error?.message || error || "");
  if (
    message.includes("product price changed") ||
    message.includes("sale total changed")
  )
    return "ราคาสินค้าเปลี่ยน กรุณาเลือกสินค้าในตะกร้าใหม่ก่อนรับชำระ";
  if (message.includes("product not found"))
    return "สินค้าบางชิ้นถูกลบแล้ว กรุณานำออกจากตะกร้า";
  if (message.includes("insufficient"))
    return "เครดิตเปลี่ยนหรือไม่พอ กรุณาเลือกบัญชีลูกค้าใหม่";
  if (message.includes("payload changed"))
    return "ข้อมูลรายการเปลี่ยน กรุณาเริ่มรายการรับชำระใหม่";
  if (message.includes("invalid amount"))
    return "จำนวนเงินไม่ถูกต้อง ใช้ทศนิยมไม่เกิน 2 ตำแหน่ง";
  return "บันทึกไม่สำเร็จ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง";
}
async function loadMoreHistory() {
  if (!canManage() || historyBusy || !historyMore || !historyRange) return;
  const version = historyVersion;
  historyBusy = true;
  try {
    const { data, error } = await cloud.rpc("list_payment_history_range", {
      p_from_time: historyRange.from,
      p_to_time: historyRange.to,
      p_before_time: historyCursor?.sort_time || null,
      p_before_key: historyCursor?.event_key || null,
      p_limit: 50,
    });
    if (error) throw error;
    if (version !== historyVersion) return;
    const rows = data || [];
    historyRows.push(...rows);
    historyCursor = rows.at(-1) || historyCursor;
    historyMore = rows.length === 50;
    renderHistory();
  } catch (error) {
    if (version === historyVersion) {
      if (!historyRows.length)
        document.getElementById("historyList").textContent =
          "โหลดประวัติไม่สำเร็จ กรุณากดรีเฟรชเพื่อลองอีกครั้ง";
      toast("โหลดประวัติไม่สำเร็จ กรุณาลองอีกครั้ง");
    }
  } finally {
    if (version === historyVersion) {
      historyBusy = false;
      const more = document.getElementById("historyMore");
      more.hidden = !historyMore;
      more.disabled = false;
    }
  }
}
function renderHistory() {
  const titles = {
    sale: "ขายสินค้า",
    "wallet-sale": "ชำระด้วยเครดิต",
    topup: "เติมเงินลูกค้า",
    "debt-payment": "รับชำระยอดค้าง",
    "initial-payment": "รับเงินตอนจดค้าง",
    "legacy-payment": "ยอดชำระจากข้อมูลเดิม",
  };
  document.getElementById("historyList").innerHTML =
    historyRows
      .map((row) => {
        const parts = [];
        if (Number(row.cash_amount) > 0)
          parts.push("เงินสด " + walletMoney(row.cash_amount));
        if (Number(row.qr_amount) > 0)
          parts.push("QR " + walletMoney(row.qr_amount));
        if (Number(row.wallet_amount) > 0)
          parts.push("ใช้เครดิต " + walletMoney(row.wallet_amount));
        if (row.event_kind === "topup")
          parts.push(
            "ชำระหนี้ " + walletMoney(row.debt_paid),
            "เพิ่มเครดิต " + walletMoney(row.wallet_credit),
          );
        const date = row.legacy
          ? "ไม่ทราบวันและช่องทางรับเงิน"
          : new Date(row.occurred_at).toLocaleString("th-TH", {
              timeZone: "Asia/Bangkok",
            });
        return (
          '<details class="debt-group"><summary><div class="row"><strong>' +
          safe(titles[row.event_kind] || row.event_kind) +
          " · " +
          safe(row.customer_name || "") +
          '</strong><strong class="debt-balance">' +
          walletMoney(row.total_amount) +
          "</strong></div><small>" +
          safe(date) +
          '</small><p class="payment-breakdown">' +
          safe(parts.join(" · ")) +
          '</p></summary><div class="debt-sales">' +
          (row.items || [])
            .filter((item) => item.name)
            .map(
              (item) =>
                "<div>" +
                safe(item.name) +
                " × " +
                Number(item.qty || 1) +
                " = " +
                walletMoney(item.line_total) +
                "</div>",
            )
            .join("") +
          "</div></details>"
        );
      })
      .join("") || '<p class="sub">ไม่มีรายการในช่วงเวลาที่เลือก</p>';
}
async function openAmountQr(amount, pending) {
  try {
    await loadQrGenerator();
    const qr = window.qrcode(0, "M");
    qr.addData(promptPayPayload(amount));
    qr.make();
    document.getElementById("paymentQr").innerHTML = qr.createSvgTag(6, 4);
    document.getElementById("paymentQrAmount").textContent =
      walletMoney(amount);
    window.pendingQrPayment = { ...pending, amount };
    document.getElementById("paymentQrModal").style.display = "flex";
  } catch (error) {
    toast("สร้าง QR ไม่สำเร็จ กรุณาลองอีกครั้ง");
  }
}

async function confirmQrPayment() {
  if (qrConfirmBusy || walletTopupBusy) return;
  qrConfirmBusy = true;
  const button = document.getElementById("qrConfirmBtn");
  button.disabled = true;
  try {
    const pending = window.pendingQrPayment;
    if (pending?.mode === "credit-initial") {
      const current = {
        p_customer_name: document.getElementById("creditName").value.trim(),
        p_due_date: document.getElementById("creditDue").value,
        p_items: walletSaleItems(),
        p_total: core.cart(cart).total,
        p_paid: Number(document.getElementById("creditPaid").value || 0),
        p_method: document.getElementById("creditPaidMethod").value,
      };
      if (JSON.stringify(current) !== pending.signature) {
        toast("ข้อมูลจดค้างเปลี่ยน กรุณาสร้าง QR ใหม่");
        return;
      }
      await saveCreditSale(true);
      if (!cart.length) closePaymentQr();
      return;
    }
    if (pending?.mode === "single-debt") {
      if (await submitDebtPayment([pending.id], pending.amount, "qr"))
        closePaymentQr();
      return;
    }
    await handleQrConfirmation();
  } catch (error) {
    console.error(error);
    toast(paymentError(error));
  } finally {
    qrConfirmBusy = false;
    button.disabled = false;
  }
}
async function showSingleDebtQr(id) {
  const amount = Number(document.getElementById("pay-" + id)?.value);
  if (!validMoney(amount) || amount <= 0) {
    toast("กรอกยอดรับชำระก่อนสร้าง QR");
    return;
  }
  await openAmountQr(amount, { mode: "single-debt", id });
}

let embeddingDbPromise = null;
async function embeddingDb() {
  if (!embeddingDbPromise)
    embeddingDbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open("shop-image-cache", 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore("embeddings", { keyPath: "key" });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch((error) => {
      embeddingDbPromise = null;
      console.warn(error);
      return null;
    });
  return embeddingDbPromise;
}
async function imageReferenceKey(reference) {
  const bytes = new TextEncoder().encode(reference);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return (
    "clip-q8-v1:" +
    Array.from(new Uint8Array(hash), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("")
  );
}
async function readEmbedding(key) {
  try {
    const db = await embeddingDb();
    if (!db) return null;
    return await new Promise((resolve) => {
      const request = db
        .transaction("embeddings")
        .objectStore("embeddings")
        .get(key);
      request.onsuccess = () =>
        resolve(request.result ? unpackVector(request.result.vector) : null);
      request.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}
async function writeEmbedding(key, vector) {
  try {
    const db = await embeddingDb();
    if (!db) return;
    await new Promise((resolve) => {
      const transaction = db.transaction("embeddings", "readwrite");
      transaction
        .objectStore("embeddings")
        .put({ key, vector: packVector(vector), saved: Date.now() });
      transaction.oncomplete = resolve;
      transaction.onerror = resolve;
      transaction.onabort = resolve;
    });
  } catch (error) {
    console.warn("Embedding cache unavailable", error);
  }
}
