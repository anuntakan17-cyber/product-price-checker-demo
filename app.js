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
let products = readStored(localStorage, "price-products", seed);
let stream = null;
let cart = readStored(sessionStorage, "shop-cart", []);
if (!Array.isArray(cart)) cart = [];
if (!Array.isArray(products)) products = seed;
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
  productDraftId = null,
  productSaveRequest = null,
  editingRevision = null,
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
    revision: Number(r.revision || 1),
  };
}
async function startCloud() {
  try {
    let { createClient } =
      await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm");
    cloud = createClient(SUPABASE_URL, SUPABASE_KEY, {
      global: { fetch: shopFetch },
    });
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
  const sessionVersion = ++accountVersion;
  const sameAccount = Boolean(
    cloudUser?.id && cloudUser.id === session?.user?.id,
  );
  const previousRole = cloudRole;
  // Supabase can re-emit the current session when Chrome returns from the
  // native camera/file picker. Recheck access without dismissing the draft.
  if (!sameAccount) clearPrivateViews();
  cloudUser = session?.user || null;
  cloudReady = false;
  // Keep the last confirmed role during same-account checks so overlapping
  // refreshes can still detect a downgrade. canManage stays false meanwhile.
  if (!sameAccount) cloudRole = null;
  document.getElementById("signOutBtn").style.display = cloudUser ? "" : "none";
  document.getElementById("signInBtn").style.display = cloudUser ? "none" : "";
  document.getElementById("manageTab").style.display = "none";
  document.getElementById("staffTab").style.display = "none";
  document.getElementById("debtTab").style.display = "none";
  document.getElementById("historyTab").style.display = "none";
  document.getElementById("walletTab").style.display = "none";
  document.getElementById("dashboardTab").style.display = "none";
  document.getElementById("walletPayBtn").style.display = "none";
  document.getElementById("importLocalBtn").style.display = "none";
  if (cloudChannel) {
    const previousChannel = cloudChannel;
    cloudChannel = null;
    await cloud.removeChannel(previousChannel);
  }
  if (sessionVersion !== accountVersion) return;
  if (cloudUser) {
    syncStatus("กำลังตรวจสิทธิ์บัญชี…");
    let { data: member, error } = await cloud
      .from("shop_members")
      .select("role")
      .eq("user_id", cloudUser.id)
      .maybeSingle();
    if (sessionVersion !== accountVersion) return;
    if (!error && ["owner", "staff"].includes(member?.role)) {
      if (sameAccount && previousRole && previousRole !== member.role)
        clearPrivateViews();
      cloudRole = member.role;
      cloudReady = true;
      document.getElementById("manageTab").style.display = "";
      document.getElementById("staffTab").style.display = "";
      document.getElementById("staffManager").style.display =
        cloudRole === "owner" ? "" : "none";
      document.getElementById("debtTab").style.display = "";
      document.getElementById("historyTab").style.display = "";
      document.getElementById("walletTab").style.display = "";
      document.getElementById("dashboardTab").style.display = "";
      document.getElementById("walletPayBtn").style.display = "";
      if (cloudRole === "owner") await renderStaff();
    } else {
      cloudRole = null;
      clearPrivateViews();
      syncStatus(error ? "บัญชียังเชื่อมข้อมูลร้านไม่ได้" : "บัญชีนี้ยังไม่มีสิทธิ์จัดการร้าน");
    }
  } else syncStatus("ค้นหาราคาได้เลย · ไม่ต้องเข้าสู่ระบบ");
  if (sessionVersion !== accountVersion) return;
  await loadCloudProducts();
  if (sessionVersion !== accountVersion) return;
  subscribeCloud();
  renderRecovery();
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
    .subscribe((status) => {
      if (status === "SUBSCRIBED") refreshShop();
      if (["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(status))
        syncStatus("การซิงค์ขาดช่วง · กรุณาตรวจราคาก่อนรับเงิน");
    });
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
  const version = accountVersion;
  let data = [],
    error = null,
    after = 0;
  for (;;) {
    const page = await cloud
      .from("products")
      .select("*")
      .gt("id", after)
      .order("id")
      .limit(100);
    if (page.error) {
      error = page.error;
      break;
    }
    if (version !== accountVersion) return;
    data.push(...(page.data || []));
    if (!page.data?.length || page.data.length < 100) break;
    after = page.data.at(-1).id;
  }
  if (error) {
    syncStatus("อ่านข้อมูลร้านไม่ได้ · ตรวจสอบการเชื่อมต่อ");
    return;
  }
  lastProductSync = Date.now();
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
  for (const product of local) {
    const { error } = await cloud.rpc("save_shop_product", {
      p_product: cloudRow(product),
      p_expected_revision: null,
      p_request_id: newWalletRequestId(),
    });
    if (error && error.code !== "23505") {
      toast("ย้ายข้อมูลบางส่วนไม่สำเร็จ กรุณารีเฟรชและตรวจรายการก่อนลองใหม่");
      return;
    }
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
  if (v !== "scan") {
    stopCamera();
    dismissResult();
  }
  if (
    (v === "manage" || v === "debts" || v === "history" || v === "wallet" || v === "dashboard") &&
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
  if (v !== "dashboard") cancelDashboardRefreshStates();
  activeView = v;
  for (let [id, display] of [
    ["scanView", v === "scan" ? "grid" : "none"],
    ["walletView", v === "wallet" ? "block" : "none"],
    ["dashboardView", v === "dashboard" ? "block" : "none"],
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
    ["dashboardTab", v === "dashboard"],
  ])
    document.getElementById(id).classList.toggle("active", on);
  const mobileDock = document.getElementById("mobileCartDock");
  if (mobileDock) mobileDock.hidden = v !== "scan";
  document.getElementById("menuPanel").classList.remove("open");
  if (v === "manage") renderAdmin();
  if (v === "dashboard") renderDashboard();
  if (v === "staff") {
    renderStaff();
    renderTerminals();
  }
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
  if (!correctingImage) pendingEmbedding = null;
  selectedSearchProductId = Number(id);
  renderProducts();
}
function renderProductThumb(img, sizeClass = "") {
  const cls = sizeClass ? `home-prod-thumb ${sizeClass}` : "home-prod-thumb";
  const fallback = `<svg class="home-thumb-fallback" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>`;
  return `<div class="${cls}">${fallback}${img ? `<img src="${safe(img)}" alt="" loading="lazy" onerror="this.remove()">` : ""}</div>`;
}
function getQuickSearchTerms() {
  if (!Array.isArray(products) || !products.length) return [];
  const seen = new Set();
  const terms = [];
  const segmenter =
    typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
      ? new Intl.Segmenter("th", { granularity: "word" })
      : null;
  for (const p of products) {
    const raw = String(p?.name || "").trim();
    if (!raw) continue;
    let token = "";
    if (segmenter) {
      for (const part of segmenter.segment(raw)) {
        const seg = String(part.segment || "").trim();
        if (part.isWordLike && seg.length >= 2) {
          token = seg;
          break;
        }
      }
    }
    if (!token) token = raw.split(/\s+/)[0].trim();
    if (!token || token.length > 18) continue;
    const key = token.toLocaleLowerCase("th");
    if (seen.has(key)) continue;
    seen.add(key);
    terms.push(token);
    if (terms.length >= 3) break;
  }
  return terms;
}
function clearHomeSearch() {
  const input = document.getElementById("search");
  if (!input) return;
  input.value = "";
  selectedSearchProductId = null;
  renderProducts();
  input.focus();
}
function applyQuickSearch(query) {
  const input = document.getElementById("search");
  if (!input) return;
  input.value = String(query || "");
  selectedSearchProductId = null;
  renderProducts();
  input.focus();
}
function scrollToCartSection() {
  const cartSection = document.getElementById("cartSection");
  if (cartSection) cartSection.scrollIntoView({ behavior: "smooth", block: "start" });
}
function updateHomeEmptyGuide() {
  const input = document.getElementById("search");
  const list = document.getElementById("productList");
  const result = document.getElementById("result");
  if (!input || !list) return;
  const q = input.value.trim();
  const clearBtn = document.getElementById("clearSearchBtn");
  if (clearBtn) clearBtn.hidden = !q;
  if (q) return;
  if (stream || (result && result.innerHTML.trim())) {
    list.innerHTML = "";
    return;
  }
  const terms = getQuickSearchTerms();
  const chipsHtml = terms.length
    ? `<div class="home-sample-hints">${terms
        .map(
          (term) =>
            `<button class="home-hint-chip" type="button" data-query="${safe(term)}" onclick="applyQuickSearch(this.dataset.query)">ลองค้น “${safe(term)}”</button>`,
        )
        .join("")}</div>`
    : "";
  list.innerHTML = `<div class="home-empty-guide"><h3>เริ่มเช็กราคาหรือคิดเงินได้ทันที</h3><p>พิมพ์ชื่อสินค้าด้านบน หรือเปิดกล้องถ่ายสินค้าเพื่อให้ระบบช่วยจับคู่ราคา</p><div class="home-steps"><div class="home-step"><span class="home-step-num">1</span><span>พิมพ์ชื่อหรือสแกนรูป</span></div><div class="home-step"><span class="home-step-num">2</span><span>แตะยืนยันสินค้าลงบิล</span></div><div class="home-step"><span class="home-step-num">3</span><span>รับเงินสด, QR หรือจดค้าง</span></div></div>${chipsHtml}</div>`;
}
function renderProducts() {
  const input = document.getElementById("search");
  const list = document.getElementById("productList");
  if (!input || !list) {
    renderCart();
    return;
  }
  let q = input.value.trim().toLocaleLowerCase("th");
  const clearBtn = document.getElementById("clearSearchBtn");
  if (clearBtn) clearBtn.hidden = !q;
  if (!q) {
    updateHomeEmptyGuide();
    renderCart();
    return;
  }
  let ps = core.search(products, q);
  list.innerHTML =
    ps
      .map((p) => {
        let selected = selectedSearchProductId === Number(p.id);
        let pid = Number(p.id);
        return `<div class="item home-product-row ${selected ? "search-selected" : ""}" onclick="selectSearchProduct(${pid})">${renderProductThumb(p.img)}<div class="meta"><strong>${safe(p.name)}</strong><small>${safe(p.detail || "")}</small></div><b class="home-product-price num">฿${Number(p.price).toLocaleString()}</b><button class="home-add-btn" type="button" onclick="event.stopPropagation();confirmProduct(${pid},'search')">+ ยืนยัน</button></div>`;
      })
      .join("") || '<div class="cart-empty"><strong>ไม่พบสินค้าที่ค้นหา</strong>ลองพิมพ์คำสั้นลง หรือใช้ปุ่มเปิดกล้อง</div>';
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
  const authVersion = accountVersion;
  if (!cloud || cloudRole !== "owner") return;
  let { data, error } = await cloud.rpc("list_shop_members");
  let box = document.getElementById("staffList");
  if (error) {
    if (authVersion !== accountVersion || cloudRole !== "owner") return;
    box.innerHTML = "<small>โหลดรายชื่อผู้ช่วยไม่ได้ · ตรวจสอบการตั้งค่าฐานข้อมูล</small>";
    return;
  }
  if (authVersion !== accountVersion || cloudRole !== "owner") return;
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
    updateProductNameSuggestions();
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
let productSuggestionIndex = -1;
function normalizeProductName(value) {
  return String(value ?? "")
    .normalize("NFC")
    .trim()
    .replace(/\s+/gu, " ")
    .toLocaleLowerCase("th-TH");
}
function findProductNameDuplicate(value, excludeId = editingProductId) {
  const name = normalizeProductName(value);
  if (!name) return null;
  return (
    products.find(
      (product) =>
        normalizeProductName(product.name) === name &&
        (excludeId === null || Number(product.id) !== Number(excludeId)),
    ) || null
  );
}
function hideProductNameSuggestions() {
  const input = document.getElementById("name");
  const list = document.getElementById("productNameSuggestions");
  list.hidden = true;
  list.replaceChildren();
  input.setAttribute("aria-expanded", "false");
  input.removeAttribute("aria-activedescendant");
  productSuggestionIndex = -1;
}
function updateProductNameSuggestions() {
  const input = document.getElementById("name");
  const list = document.getElementById("productNameSuggestions");
  const feedback = document.getElementById("productNameFeedback");
  const duplicate = findProductNameDuplicate(input.value);
  const query = normalizeProductName(input.value);
  const matches = query
    ? products
        .filter(
          (product) =>
            (editingProductId === null ||
              Number(product.id) !== Number(editingProductId)) &&
            normalizeProductName(product.name).includes(query),
        )
        .sort((a, b) => {
          const aExact = normalizeProductName(a.name) === query;
          const bExact = normalizeProductName(b.name) === query;
          return aExact === bExact
            ? String(a.name).localeCompare(String(b.name), "th")
            : aExact
              ? -1
              : 1;
        })
        .slice(0, 8)
    : [];
  list.replaceChildren();
  matches.forEach((product, index) => {
    const option = document.createElement("button");
    option.type = "button";
    option.id = "product-name-option-" + index;
    option.className = "product-suggestion";
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", "false");
    option.dataset.productId = String(product.id);
    const name = document.createElement("span");
    name.textContent = product.name;
    const price = document.createElement("small");
    price.textContent = "฿" + Number(product.price).toLocaleString("th-TH");
    option.append(name, price);
    list.append(option);
  });
  list.hidden = matches.length === 0;
  input.setAttribute("aria-expanded", String(matches.length > 0));
  input.removeAttribute("aria-activedescendant");
  productSuggestionIndex = -1;
  feedback.classList.toggle("is-duplicate", Boolean(duplicate));
  feedback.textContent = duplicate
    ? "มีสินค้าชื่อนี้แล้ว แตะรายการด้านบนเพื่อแก้ไข"
    : matches.length
      ? "พบสินค้าเดิม แตะเพื่อแก้ไข หรือพิมพ์ชื่อใหม่"
      : "";
  document.getElementById("saveProductBtn").disabled =
    photosPending > 0 || savingProduct || Boolean(duplicate);
}
function chooseProductNameSuggestion(productId) {
  hideProductNameSuggestions();
  editProduct(Number(productId));
}
document
  .getElementById("name")
  .addEventListener("input", updateProductNameSuggestions);
document
  .getElementById("name")
  .addEventListener("focus", updateProductNameSuggestions);
document.getElementById("name").addEventListener("keydown", (event) => {
  const options = [
    ...document.querySelectorAll("#productNameSuggestions [data-product-id]"),
  ];
  if (event.key === "Escape") {
    hideProductNameSuggestions();
    return;
  }
  if (!options.length) return;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const step = event.key === "ArrowDown" ? 1 : -1;
    productSuggestionIndex =
      (productSuggestionIndex + step + options.length) % options.length;
    options.forEach((option, index) =>
      option.setAttribute(
        "aria-selected",
        String(index === productSuggestionIndex),
      ),
    );
    event.currentTarget.setAttribute(
      "aria-activedescendant",
      options[productSuggestionIndex].id,
    );
  } else if (event.key === "Enter" && productSuggestionIndex >= 0) {
    event.preventDefault();
    chooseProductNameSuggestion(
      options[productSuggestionIndex].dataset.productId,
    );
  }
});
document
  .getElementById("productNameSuggestions")
  .addEventListener("click", (event) => {
    const option = event.target.closest("[data-product-id]");
    if (option) chooseProductNameSuggestion(option.dataset.productId);
  });
document.addEventListener("click", (event) => {
  const field = document.querySelector(".product-name-field");
  if (field && !field.contains(event.target)) hideProductNameSuggestions();
});
function removeProductPhoto(index) {
  if (savingProduct) return;
  productPhotoItems.splice(index, 1);
  renderProductPhotoPreview();
}
async function addProduct() {
  if (!canManage() || savingProduct || photosPending) return;
  const name = document.getElementById("name").value.trim();
  const duplicate = findProductNameDuplicate(name);
  if (duplicate) {
    updateProductNameSuggestions();
    toast('มีสินค้า "' + duplicate.name + '" อยู่แล้ว แตะรายการเดิมเพื่อแก้ไข');
    return;
  }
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
  productDraftId ||= Date.now();
  const images = productPhotoItems.map((item) => item.data);
  const product = {
    ...existing,
    id: editingProductId ?? productDraftId,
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
    const payload = cloudRow(product);
    const signature = JSON.stringify(payload);
    if (!productSaveRequest || productSaveRequest.signature !== signature)
      productSaveRequest = { signature, id: newWalletRequestId() };
    const { data, error } = await cloud.rpc("save_shop_product", {
      p_product: payload,
      p_expected_revision: wasEditing ? editingRevision : null,
      p_request_id: productSaveRequest.id,
    });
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
    if (error?.code === "23505") {
      updateProductNameSuggestions();
      toast("มีสินค้าชื่อนี้แล้ว กรุณาเลือกสินค้าเดิมเพื่อแก้ไข");
    } else {
      toast(
        error?.message?.includes("product changed") ||
          error?.message?.includes("product not found")
          ? "สินค้านี้ถูกแก้หรือลบจากอีกเครื่อง กรุณาเปิดแก้ไขใหม่"
          : "บันทึกสินค้าไม่สำเร็จ เก็บแบบร่างไว้แล้ว กรุณาลองอีกครั้ง",
      );
    }
  } finally {
    savingProduct = false;
    updateProductNameSuggestions();
  }
}
function editProduct(id) {
  if (savingProduct) return;
  let p = products.find((x) => x.id === id);
  if (!p) return;
  photoDraftVersion++;
  editingProductId = id;
  editingRevision = p.revision || 1;
  productSaveRequest = null;
  document.getElementById("name").value = p.name;
  hideProductNameSuggestions();
  document.getElementById("price").value = p.price;
  document.getElementById("detail").value = p.detail || "";
  productPhotoItems = (p.images?.length ? p.images : p.img ? [p.img] : []).map(
    (data) => ({ data }),
  );
  renderProductPhotoPreview();
  document.getElementById("productFormTitle").textContent = "แก้ไขสินค้า";
  document.getElementById("saveProductBtn").textContent = "บันทึกการแก้ไข";
  document.getElementById("cancelEditBtn").style.display = "";
  updateProductNameSuggestions();
  document
    .getElementById("manageView")
    .scrollIntoView({ behavior: "smooth", block: "start" });
}
function cancelEdit(force = false) {
  if (savingProduct && !force) return;
  photoDraftVersion++;
  editingProductId = null;
  productDraftId = null;
  productSaveRequest = null;
  editingRevision = null;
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
  hideProductNameSuggestions();
  updateProductNameSuggestions();
}
async function removeProduct(id) {
  if (!window.confirm("ยืนยันลบรายการที่เลือกหรือไม่?")) return;
  if (!canManage()) {
    toast("ต้องเข้าสู่ระบบด้วยบัญชีร้านก่อน");
    return;
  }
  const product = products.find((p) => Number(p.id) === Number(id));
  if (!product) return;
  let { error } = await cloud.rpc("delete_shop_product", {
    p_id: Number(id),
    p_expected_revision: product.revision || 1,
  });
  if (error) {
    toast("ลบสินค้าไม่สำเร็จ อาจมีการแก้ไขจากอีกเครื่อง กรุณารีเฟรชและตรวจอีกครั้ง");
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
  r.innerHTML = `${p.img ? `<img src="${safe(p.img)}" alt="">` : ""}<div class="result-info"><small>ตรวจสอบสินค้าที่พบ</small><div><strong>${safe(p.name)}</strong></div><div class="price">฿${Number(p.price).toLocaleString()}</div><small>${safe(p.detail || "")}</small><div class="result-actions"><button class="primary" onclick="event.stopPropagation();confirmProduct(${p.id})">ยืนยันสินค้า</button><button class="ghost" onclick="event.stopPropagation();continueCorrection()">เลือกสินค้าที่ถูกต้องแทน</button></div></div>`;
  updateHomeEmptyGuide();
  r.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
function confirmProduct(id, source = "result") {
  if (checkoutBusy || walletPayBusy) return;
  if (
    source !== "search" &&
    selectedSearchProductId === null &&
    !document.getElementById("result").innerHTML
  )
    return;
  const p = products.find((x) => Number(x.id) === Number(id));
  if (!p) return;
  const embedding =
    source === "search"
      ? correctingImage
        ? pendingEmbedding
        : null
      : pendingEmbedding;
  selectedSearchProductId = null;
  dismissResult();
  cart.push({
    id: p.id,
    name: p.name,
    detail: p.detail,
    price: Number(p.price),
    img: p.img,
  });
  renderProducts();
  toast("ยืนยันสินค้าและเพิ่มในรายการแล้ว");
  if (embedding) saveConfirmedLearning(p, embedding);
}
async function saveConfirmedLearning(p, embedding) {
  const vector = packVector(embedding);
  p.learned = [...(p.learned || []), vector].slice(-16);
  persistProducts();
  if (!canManage() && !localStorage.getItem("shop-device-token")) return;
  const queue = readStored(localStorage, "shop-learning-queue", []);
  if (!queue.some((row) => row.product_id === p.id && row.embedding === vector))
    queue.push({ product_id: p.id, embedding: vector });
  try {
    localStorage.setItem(
      "shop-learning-queue",
      JSON.stringify(queue.slice(-100)),
    );
  } catch {}
  await flushLearning();
}
async function flushLearning() {
  if (learningSyncBusy || !cloud || navigator.onLine === false) return;
  learningSyncBusy = true;
  try {
    for (const row of readStored(localStorage, "shop-learning-queue", [])) {
      const { error } = await cloud.rpc("record_shop_learning", {
        p_product_id: row.product_id,
        p_embedding: row.embedding,
        p_device_token: localStorage.getItem("shop-device-token"),
      });
      if (error) break;
      addSharedLearning(row);
      const queue = readStored(localStorage, "shop-learning-queue", []).filter(
        (item) =>
          item.product_id !== row.product_id ||
          item.embedding !== row.embedding,
      );
      localStorage.setItem("shop-learning-queue", JSON.stringify(queue));
    }
  } catch (error) {
    console.warn("Learning sync deferred", error);
  } finally {
    learningSyncBusy = false;
  }
}
function continueCorrection() {
  const embedding = pendingEmbedding;
  dismissResult();
  pendingEmbedding = embedding;
  correctingImage = Boolean(embedding);
  let q = document.getElementById("search");
  q.focus();
  toast(
    pendingEmbedding
      ? "ค้นหาสินค้าที่ถูกต้อง แล้วกดยืนยันเพื่อบันทึกภาพตัวอย่าง"
      : "ค้นหาสินค้าจากชื่อได้เลย",
  );
}
function dismissResult() {
  pendingEmbedding = null;
  correctingImage = false;
  let r = document.getElementById("result");
  if (r) {
    r.style.display = "none";
    r.innerHTML = "";
  }
  updateHomeEmptyGuide();
}
function renderCart() {
  try {
    sessionStorage.setItem(
      "shop-cart",
      JSON.stringify(cart.map(({ img, ...item }) => item)),
    );
  } catch (error) {
    console.warn("Cart draft storage unavailable", error);
  }
  let box = document.getElementById("cartItems");
  if (!box) return;
  const summary = core.cart(cart);
  const grouped = summary.items;
  const totalQty = grouped.reduce((sum, item) => sum + Number(item.qty || 0), 0);
  const totalText = "฿" + summary.total.toLocaleString();
  box.innerHTML = grouped.length
    ? grouped
        .map(
          (p) =>
            `<div class="cart-line">${renderProductThumb(p.img, "is-sm")}<div class="meta"><strong>${safe(p.name)}</strong><small class="num">฿${p.price.toLocaleString()} × ${p.qty} = ฿${p.line_total.toLocaleString()}</small></div><div class="qty-controls"><button type="button" aria-label="ลดจำนวน" onclick="adjustCartQuantity(${p.id},-1)">−</button><b class="num">${p.qty}</b><button type="button" aria-label="เพิ่มจำนวน" onclick="adjustCartQuantity(${p.id},1)">+</button></div></div>`,
        )
        .join("")
    : '<div class="cart-empty"><strong>ยังไม่มีสินค้าในบิล</strong>ค้นหาหรือสแกนสินค้าเพื่อเริ่มคิดเงิน</div>';
  document.getElementById("cartTotal").textContent = totalText;
  const countPill = document.getElementById("cartCountPill");
  if (countPill) countPill.textContent = `${totalQty} ชิ้น`;
  const dockMeta = document.getElementById("mobileDockMeta");
  if (dockMeta)
    dockMeta.textContent = totalQty ? `ยืนยันแล้ว ${totalQty} ชิ้น` : "ยังไม่มีสินค้า";
  const dockTotal = document.getElementById("mobileDockTotal");
  if (dockTotal) dockTotal.textContent = totalText;
  const disableActions = !grouped.length || checkoutBusy || walletPayBusy;
  for (const id of [
    "clearCartBtn",
    "payPrimaryBtn",
    "creditBtn",
    "walletPayBtn",
    "mobileDockBtn",
  ]) {
    const btn = document.getElementById(id);
    if (btn) btn.disabled = disableActions;
  }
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
  renderCart();
  try {
    const { data, error } = await reliableRpc("record_shop_sale", {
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
    renderCart();
  }
}
let splitParticipants = ["", ""];
const splitSearchTimers = new Map();
function splitShareCents(total, count) {
  const safeCount = Math.max(1, Math.floor(Number(count) || 1));
  const totalCents = Math.max(0, Math.round(Number(total || 0) * 100));
  const baseCents = Math.floor(totalCents / safeCount);
  const remainder = totalCents - baseCents * safeCount;
  return Array.from(
    { length: safeCount },
    (_, index) => baseCents + (index < remainder ? 1 : 0),
  );
}
function buildSplitGroupLabel(names) {
  const joined = names.join(" / ");
  if (joined.length <= 120) return joined;
  const kept = [];
  for (let i = 0; i < names.length; i++) {
    const remaining = names.length - (i + 1);
    const suffix = remaining > 0 ? ` และอีก ${remaining} คน` : "";
    const candidate = [...kept, names[i]].join(" / ") + suffix;
    if (candidate.length <= 120) {
      kept.push(names[i]);
    } else {
      if (!kept.length) {
        const fallbackSuffix =
          names.length > 1 ? ` และอีก ${names.length - 1} คน` : "";
        const maxPrefix = Math.max(1, 120 - fallbackSuffix.length);
        let safePrefix = "";
        for (const ch of Array.from(names[0])) {
          if (safePrefix.length + ch.length > maxPrefix) break;
          safePrefix += ch;
        }
        return ((safePrefix || Array.from(names[0])[0] || "") + fallbackSuffix).slice(
          0,
          120,
        );
      }
      break;
    }
  }
  const rest = names.length - kept.length;
  return (kept.join(" / ") + (rest > 0 ? ` และอีก ${rest} คน` : "")).slice(
    0,
    120,
  );
}
function formatSplitBaht(cents) {
  return (
    "฿" +
    (Number(cents || 0) / 100).toLocaleString("th-TH", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}
const splitSearchSeq = new Map();
function clearSplitSearchTimers() {
  for (const timer of splitSearchTimers.values()) clearTimeout(timer);
  splitSearchTimers.clear();
  splitSearchSeq.clear();
}
function updateCreditSaveButtonLabel(split) {
  const button = document.getElementById("saveCreditBtn");
  if (!button) return;
  button.textContent = split
    ? `บันทึกบิลหาร (${splitParticipants.length} คน)`
    : "บันทึกรายการค้าง";
}
function updateSplitPreviewAndValidation() {
  const count = splitParticipants.length;
  const total = cart.length ? core.cart(cart).total : 0;
  const shares = splitShareCents(total, count);
  const sumCents = shares.reduce((sum, value) => sum + value, 0);
  const minShare = Math.min(...shares);
  const maxShare = Math.max(...shares);

  const perPerson = document.getElementById("creditSplitPerPerson");
  if (perPerson) {
    perPerson.textContent =
      minShare === maxShare
        ? `คนละ ${formatSplitBaht(minShare)}`
        : `${formatSplitBaht(minShare)}–${formatSplitBaht(maxShare)}/คน`;
  }
  shares.forEach((cents, index) => {
    const badge = document.getElementById(`creditParticipantShare-${index}`);
    if (badge) badge.textContent = formatSplitBaht(cents);
  });

  const normalized = splitParticipants.map((value) =>
    String(value || "")
      .trim()
      .toLocaleLowerCase("th"),
  );
  const counts = new Map();
  for (const key of normalized) {
    if (!key) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const duplicateNames = [];
  const duplicateKeys = new Set();
  splitParticipants.forEach((value, index) => {
    const trimmed = String(value || "").trim();
    const key = normalized[index];
    const isDuplicate = Boolean(key && counts.get(key) > 1);
    if (isDuplicate && !duplicateKeys.has(key)) {
      duplicateKeys.add(key);
      duplicateNames.push(trimmed);
    }
    const input = document.getElementById(`creditParticipant-${index}`);
    if (input) {
      input.classList.toggle("split-input-error", isDuplicate);
      input.setAttribute("aria-invalid", isDuplicate ? "true" : "false");
    }
  });

  const feedback = document.getElementById("creditSplitFeedback");
  if (feedback) {
    if (duplicateNames.length) {
      feedback.textContent = `พบชื่อผู้ร่วมซื้อซ้ำ: ${duplicateNames.map((n) => `"${n}"`).join(", ")} กรุณาแก้ไขไม่ให้ซ้ำกัน`;
      feedback.hidden = false;
    } else {
      feedback.textContent = "";
      feedback.hidden = true;
    }
  }

  const summary = document.getElementById("creditSplitTotalCheck");
  if (summary) {
    const remainder = sumCents % count;
    const zeroCount = shares.filter((value) => value === 0).length;
    const remainderNote =
      remainder === 1
        ? " · คนที่ 1 +฿0.01"
        : remainder > 1
          ? ` · คนที่ 1–${remainder} +฿0.01`
          : "";
    const zeroNote = zeroCount > 0 ? ` · ${zeroCount} คนยอด ฿0.00` : "";
    summary.textContent =
      `รวม ${formatSplitBaht(sumCents)} (${count} คน) · ตรงยอดบิล` +
      remainderNote +
      zeroNote;
  }

  const split = document.getElementById("creditSplitEnabled")?.checked === true;
  updateCreditSaveButtonLabel(split);
}
function searchSplitParticipantNames(index, value, list, input) {
  if (!list || !input) return;
  const existingTimer = splitSearchTimers.get(index);
  if (existingTimer) clearTimeout(existingTimer);
  const seq = (splitSearchSeq.get(index) || 0) + 1;
  splitSearchSeq.set(index, seq);
  list.replaceChildren();
  list.style.display = "none";
  const q = String(value || "").trim();
  if (q.length < 1 || !cloud) return;
  const timer = setTimeout(async () => {
    try {
      const { data, error } = await cloud.rpc("search_credit_customers", {
        search_text: q,
      });
      if (error) throw error;
      if (
        splitSearchSeq.get(index) !== seq ||
        !input.isConnected ||
        input.value.trim() !== q
      )
        return;
      list.replaceChildren();
      for (const row of data || []) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "customer-suggestion";
        button.setAttribute("role", "option");
        button.textContent = row.customer_name;
        button.onclick = () => {
          input.value = row.customer_name;
          splitParticipants[index] = row.customer_name;
          list.replaceChildren();
          list.style.display = "none";
          updateSplitPreviewAndValidation();
        };
        list.appendChild(button);
      }
      list.style.display = list.childElementCount ? "grid" : "none";
    } catch (e) {
      console.warn("ค้นหาชื่อลูกค้าไม่ได้", e);
    }
  }, 180);
  splitSearchTimers.set(index, timer);
}
function toggleCreditSplit(enabled) {
  const panel = document.getElementById("creditSplitParticipants");
  const singleField = document.getElementById("creditSingleCustomerField");
  const advanceFields = document.getElementById("creditAdvancePaymentFields");
  const splitNote = document.getElementById("creditSplitNote");
  const nameInput = document.getElementById("creditName");
  const suggestions = document.getElementById("customerNameSuggestions");
  const paidInput = document.getElementById("creditPaid");
  const paidMethod = document.getElementById("creditPaidMethod");
  if (!panel) return;

  creditAttempt = null;
  clearTimeout(customerSearchTimer);
  clearSplitSearchTimers();
  if (suggestions) {
    suggestions.replaceChildren();
    suggestions.style.display = "none";
  }

  if (enabled) {
    const typedSingle = nameInput?.value.trim() || "";
    if (typedSingle && !splitParticipants[0]?.trim()) {
      splitParticipants[0] = typedSingle;
    }
    if (paidInput) paidInput.value = "0";
    if (paidMethod) paidMethod.value = "cash";
  } else if (nameInput && !nameInput.value.trim()) {
    const firstMember = splitParticipants[0]?.trim() || "";
    if (firstMember) nameInput.value = firstMember;
  }

  if (singleField) singleField.hidden = enabled;
  if (advanceFields) advanceFields.hidden = enabled;
  if (splitNote) splitNote.hidden = !enabled;
  panel.hidden = !enabled;

  if (enabled) renderSplitParticipants();
  updateCreditSaveButtonLabel(enabled);
}
function renderSplitParticipants(focusIndex = null) {
  const panel = document.getElementById("creditSplitParticipants");
  if (!panel) return;
  clearSplitSearchTimers();
  panel.replaceChildren();

  const header = document.createElement("div");
  header.className = "split-credit-head";
  const heading = document.createElement("strong");
  heading.textContent = `ผู้ร่วมซื้อ (${splitParticipants.length} คน)`;
  const pill = document.createElement("span");
  pill.id = "creditSplitPerPerson";
  pill.className = "split-per-person-pill";
  header.append(heading, pill);
  panel.appendChild(header);

  for (let index = 0; index < splitParticipants.length; index++) {
    const row = document.createElement("div");
    row.className = "split-credit-row";

    const rowHead = document.createElement("div");
    rowHead.className = "split-credit-row-head";
    const label = document.createElement("label");
    label.className = "split-credit-label";
    label.htmlFor = `creditParticipant-${index}`;
    label.textContent = `ผู้ร่วมซื้อคนที่ ${index + 1}`;
    const shareBadge = document.createElement("span");
    shareBadge.id = `creditParticipantShare-${index}`;
    shareBadge.className = "split-share-badge";
    rowHead.append(label, shareBadge);

    const controls = document.createElement("div");
    controls.className =
      splitParticipants.length > 2
        ? "split-credit-row-controls has-remove"
        : "split-credit-row-controls";
    const input = document.createElement("input");
    input.id = `creditParticipant-${index}`;
    input.className = "login-input";
    input.maxLength = 120;
    input.autocomplete = "off";
    input.placeholder = `ชื่อผู้ร่วมซื้อคนที่ ${index + 1}`;
    input.value = splitParticipants[index] || "";

    const suggestions = document.createElement("div");
    suggestions.id = `creditParticipantSuggestions-${index}`;
    suggestions.className = "customer-suggestions";
    suggestions.setAttribute("role", "listbox");
    suggestions.style.display = "none";

    input.oninput = () => {
      splitParticipants[index] = input.value;
      updateSplitPreviewAndValidation();
      searchSplitParticipantNames(index, input.value, suggestions, input);
    };
    controls.appendChild(input);

    if (splitParticipants.length > 2) {
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "ghost split-remove-button";
      remove.textContent = "×";
      remove.setAttribute("aria-label", `ลบผู้ร่วมซื้อคนที่ ${index + 1}`);
      remove.title = "ลบผู้ร่วมซื้อคนนี้";
      remove.onclick = () => {
        splitParticipants.splice(index, 1);
        creditAttempt = null;
        renderSplitParticipants(Math.min(index, splitParticipants.length - 1));
      };
      controls.appendChild(remove);
    }

    row.append(rowHead, controls, suggestions);
    panel.appendChild(row);
  }

  const feedback = document.createElement("p");
  feedback.id = "creditSplitFeedback";
  feedback.className = "split-credit-feedback";
  feedback.setAttribute("role", "status");
  feedback.hidden = true;
  panel.appendChild(feedback);

  const add = document.createElement("button");
  add.type = "button";
  add.className = "soft split-add-button";
  add.textContent = `+ เพิ่มผู้ร่วมซื้อ (ตอนนี้ ${splitParticipants.length} คน)`;
  add.onclick = () => {
    splitParticipants.push("");
    creditAttempt = null;
    renderSplitParticipants(splitParticipants.length - 1);
  };
  panel.appendChild(add);

  const summary = document.createElement("p");
  summary.id = "creditSplitTotalCheck";
  summary.className = "split-credit-summary";
  panel.appendChild(summary);

  const hint = document.createElement("p");
  hint.className = "split-credit-hint";
  hint.textContent =
    splitParticipants.length === 2
      ? "อย่างน้อย 2 คน · ยกเลิกติ๊กด้านบนเพื่อจดค้างคนเดียว"
      : "แตะ × เพื่อลบเฉพาะแถวที่ต้องการได้";
  panel.appendChild(hint);

  updateSplitPreviewAndValidation();
  if (focusIndex !== null) {
    document.getElementById(`creditParticipant-${focusIndex}`)?.focus();
  }
}
function splitParticipantNames() {
  return splitParticipants.map((value) => String(value || "").trim());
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
  splitParticipants = ["", ""];
  const splitToggle = document.getElementById("creditSplitEnabled");
  if (splitToggle) splitToggle.checked = false;
  document.getElementById("creditPaid").value = "0";
  const today = new Date();
  document.getElementById("creditDue").value = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");
  document.getElementById("creditPaidMethod").value = "cash";
  toggleCreditSplit(false);
  document.getElementById("creditModal").style.display = "flex";
}
function closeCreditForm() {
  if (checkoutBusy) return;
  clearTimeout(customerSearchTimer);
  clearSplitSearchTimers();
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
  const split = document.getElementById("creditSplitEnabled")?.checked === true;
  const names = split ? splitParticipantNames() : [];
  const name = split
    ? buildSplitGroupLabel(names)
    : document.getElementById("creditName").value.trim();
  const due = document.getElementById("creditDue").value;
  const total = core.cart(cart).total;
  const paid = split ? 0 : Number(document.getElementById("creditPaid").value || 0);
  const method = document.getElementById("creditPaidMethod").value;
  if (!name || !due) {
    toast(split ? "กรอกชื่อผู้ร่วมซื้อและวันที่คาดว่าจะจ่าย" : "กรอกชื่อลูกค้าและวันที่คาดว่าจะจ่าย");
    return;
  }
  if (split) {
    const normalized = names.map((value) => value.toLocaleLowerCase("th"));
    if (
      names.length < 2 ||
      names.some((value) => value.length < 1 || value.length > 120) ||
      new Set(normalized).size !== names.length
    ) {
      toast("กรอกชื่อผู้ร่วมซื้ออย่างน้อย 2 คน (ไม่เกิน 120 ตัวอักษร/คน) และห้ามชื่อซ้ำ");
      return;
    }
    if (paid > 0) {
      toast("บิลหารต้องเริ่มเป็นรายการค้างเต็มจำนวน");
      return;
    }
  }
  if (!validMoney(paid) || paid > total || total <= 0) {
    toast("กรอกยอดจ่ายล่วงหน้าให้ถูกต้อง ทศนิยมไม่เกิน 2 ตำแหน่ง");
    return;
  }
  const payload = split
    ? {
        p_customer_name: name,
        p_due_date: due,
        p_items: walletSaleItems(),
        p_total: total,
        p_participants: names,
      }
    : {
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
  if (!split && paid > 0 && method === "qr" && !confirmedQr) {
    await openAmountQr(paid, { mode: "credit-initial", signature });
    return;
  }
  checkoutBusy = true;
  const button = document.getElementById("saveCreditBtn");
  button.disabled = true;
  renderCart();
  try {
    const { error } = await reliableRpc(split ? "record_split_credit_sale" : "record_credit_sale", {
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
    renderCart();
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
  const authVersion = accountVersion;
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
  if (authVersion !== accountVersion || !canManage()) return;
  if (error) {
    debtRows = [];
    box.innerHTML =
      '<div class="sub">โหลดรายการไม่ได้ · อาจยังไม่ได้ติดตั้งส่วนขายเชื่อในฐานข้อมูล</div>';
    return;
  }
  debtRows = data || [];
  const groups = core.debts(debtRows);
  box.innerHTML =
    groups
      .map((g, gi) => {
        let balance = g.balance;
        let unpaidIds = g.sales
          .filter((d) => Number(d.amount_paid) < Number(d.total_amount))
          .map((d) => d.id)
          .join(",");
        return `<details class="debt-group" data-customer-name="${safe(g.name.toLocaleLowerCase("th"))}"><summary><div class="row"><strong>${safe(g.name)} · ${g.sales.length} รายการ</strong><strong class="debt-balance">ค้าง ฿${balance.toLocaleString()}</strong></div><small>ยอดรวม ฿${g.total.toLocaleString()} · จ่ายแล้ว ฿${g.paid.toLocaleString()} · แตะเพื่อดูรายละเอียด</small></summary>${
          balance > 0
            ? `<div style="padding:0 14px 12px"><button class="soft" style="width:100%" onclick="recordFullCashPayment([${unpaidIds}],${balance})">รับเงินสดทั้งหมด ฿${balance.toLocaleString()}</button><button class="primary" style="width:100%;margin-top:8px" onclick="showDebtQr([${unpaidIds}],${balance})">สร้าง QR ชำระทั้งหมด ฿${balance.toLocaleString()}</button><button type="button" class="ghost debt-share-button" aria-label="แชร์รายการ" title="แชร์รายการ" onclick="shareDebtGroup(${gi})"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="18" cy="5" r="3" stroke="currentColor" stroke-width="2"/><circle cx="6" cy="12" r="3" stroke="currentColor" stroke-width="2"/><circle cx="18" cy="19" r="3" stroke="currentColor" stroke-width="2"/><path d="m8.7 10.7 6.6-3.4M8.7 13.3l6.6 3.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button></div>`
            : ""
        }<div class="debt-sales">${g.sales
          .map((d) => {
            let items = Array.isArray(d.items) ? d.items : [],
              due = Math.max(0, Number(d.total_amount) - Number(d.amount_paid));
            const participants = Array.isArray(d.split_participants)
              ? d.split_participants
              : [];
            const participantHtml = participants.length
              ? `<div class="split-debt-members"><strong>ส่วนแบ่งรายคน</strong>${participants
                  .map((participant, participantIndex) => {
                    const memberDue = Math.max(
                      0,
                      Number(participant.share_amount) -
                        Number(participant.amount_paid || 0),
                    );
                    return `<div class="split-debt-member"><span>${safe(participant.name)} · ฿${Number(participant.share_amount).toLocaleString()} · ค้าง ฿${memberDue.toLocaleString()}</span>${memberDue > 0 ? `<div class="debt-pay"><input id="split-pay-${d.id}-${participantIndex}" type="number" min="0.01" max="${memberDue}" step="0.01" placeholder="ยอดของคนนี้"><button class="soft" onclick="recordSplitPayment(${d.id},${participantIndex},${memberDue})">บันทึกรับเงิน</button></div>` : "<small>ชำระครบแล้ว</small>"}</div>`;
                  })
                  .join("")}</div>`
              : "";
            return `<article class="debt-sale"><div class="row"><strong>${new Date(d.created_at).toLocaleDateString("th-TH")} · นัด ${safe(d.due_date || "ไม่ระบุ")}</strong><strong>ค้าง ฿${due.toLocaleString()}</strong></div><div class="debt-items">${items.map((i, ix) => `<div class="debt-product-row"><span>${safe(i.name)} × ${Number(i.qty || 1)} = ฿${Number(i.line_total ?? Number(i.price || i.unit_price) * Number(i.qty || 1)).toLocaleString()}</span>${participants.length ? "<small>บิลหาร: ลบสินค้าไม่ได้</small>" : `<button class="ghost" onclick="removeCreditItem('${d.id}',${ix})">ลบสินค้า</button>`}</div>`).join("")}<br>ยอดครั้งนี้ ฿${Number(d.total_amount).toLocaleString()} · จ่ายแล้ว ฿${Number(d.amount_paid).toLocaleString()}</div>${participantHtml}${!participants.length && due > 0 ? `<div class="debt-pay"><input id="pay-${d.id}" type="number" min="0.01" max="${due}" step="0.01" placeholder="ยอดที่รับชำระ"><button class="soft" onclick="recordPayment('${d.id}',${d.amount_paid},${d.total_amount})">บันทึกรับเงิน</button><button class="ghost" onclick="showSingleDebtQr('${d.id}')">สร้าง QR</button></div>` : !participants.length ? "<small>ชำระครบแล้ว</small>" : ""}</article>`;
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
  document.getElementById("historyTotals").textContent = "";
  const version = historyVersion;
  await loadMoreHistory();
  if (version === historyVersion) {
    const { data, error } = await cloud.rpc("shop_period_totals", {
      p_from_time: range.from,
      p_to_time: range.to,
    });
    if (!error && version === historyVersion && canManage())
      document.getElementById("historyTotals").textContent =
        "ยอดขาย " +
        walletMoney(data.sales) +
        " · รับเงินสด " +
        walletMoney(data.cash) +
        " · รับ QR " +
        walletMoney(data.qr) +
        " · ใช้เครดิต " +
        walletMoney(data.wallet);
  }
}

function dashboardFiveDayRanges(now = new Date()) {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
  }).format(now);
  const todayStart = new Date(today + "T00:00:00+07:00");
  return Array.from({ length: 5 }, (_, index) => {
    const start = new Date(
      todayStart.getTime() - (4 - index) * 24 * 60 * 60 * 1000,
    );
    return {
      start,
      from: start.toISOString(),
      to: new Date(start.getTime() + 24 * 60 * 60 * 1000).toISOString(),
    };
  });
}

function dashboardFiveDayChart(rows) {
  const max = Math.max(...rows.map((row) => row.sales), 1);
  const bars = rows
    .map((row) => {
      const height = row.sales > 0 ? Math.max(12, (row.sales / max) * 100) : 4;
      const label = row.start.toLocaleDateString("th-TH", {
        timeZone: "Asia/Bangkok",
        day: "numeric",
        month: "short",
      });
      return `
        <div class="sales-chart-column">
          <span class="sales-chart-value">${row.sales > 0 ? walletMoney(row.sales) : "0"}</span>
          <div class="sales-chart-track" aria-label="${label} ยอดขาย ${walletMoney(row.sales)}">
            <span class="sales-chart-bar" style="height:${height}%"></span>
          </div>
          <span class="sales-chart-label">${label}</span>
        </div>
      `;
    })
    .join("");
  return `<div class="sales-chart" role="img" aria-label="ยอดขายย้อนหลัง 5 วัน">${bars}</div>`;
}

async function renderDashboard(manageRefreshState = true) {
  const requestVersion = ++dashboardVersion;
  const refreshToken = Symbol("dashboard-refresh");
  const finishRefresh = () => {
    if (!manageRefreshState) return;
    dashboardRefreshTokens.delete(refreshToken);
    setSharedRefreshState(false, refreshToken);
  };
  if (manageRefreshState) {
    cancelDashboardRefreshStates();
    dashboardRefreshTokens.add(refreshToken);
    setSharedRefreshState(true, refreshToken);
  }

  const authVersion = accountVersion;
  if (!canManage()) {
    finishRefresh();
    return;
  }
  const statsBox = document.getElementById("dashboardStats");
  const noteBox = document.getElementById("dashboardNote");
  if (!statsBox || !noteBox) {
    finishRefresh();
    return;
  }
  statsBox.innerHTML = '<div class="sub">กำลังโหลดภาพรวม…</div>';
  noteBox.textContent = "";

  const fiveDayRanges = dashboardFiveDayRanges();

  let todaySales = 0,
    todayCash = 0,
    todayQr = 0,
    todayWallet = 0;
  let debtCount = 0,
    debtBalance = 0;
  let walletCount = 0,
    walletBalance = 0;

  const loadAllDebts = async () => {
    const rows = [];
    let after = 0;
    for (;;) {
      const page = await cloud.rpc("list_open_credit_sales", {
        p_after_id: after,
        p_limit: 200,
      });
      if (page.error) throw page.error;
      const pageRows = page.data || [];
      rows.push(...pageRows);
      if (pageRows.length < 200) return rows;
      const next = pageRows.at(-1)?.id;
      if (next == null || next === after)
        throw new Error("ไม่สามารถเลื่อนไปหน้าถัดไปของรายการค้างได้");
      after = next;
    }
  };
  const [fiveSales, debts, wallets] = await Promise.allSettled([
    Promise.all(
      fiveDayRanges.map(async (day) => {
        const result = await cloud.rpc("shop_period_totals", {
          p_from_time: day.from,
          p_to_time: day.to,
        });
        if (result.error) throw result.error;
        if (!result.data || typeof result.data !== "object")
          throw new Error("ข้อมูลยอดขายรายวันไม่ถูกต้อง");
        const data = result.data;
        return {
          start: day.start,
          sales: Number(data.sales || 0),
          cash: Number(data.cash || 0),
          qr: Number(data.qr || 0),
          wallet: Number(data.wallet || 0),
        };
      }),
    ),
    loadAllDebts().then((data) => ({ data })),
    cloud.rpc("search_customer_wallets", { p_search_text: "" }),
  ]);
  const dashboardView = document.getElementById("dashboardView");
  if (
    requestVersion !== dashboardVersion ||
    authVersion !== accountVersion ||
    !canManage() ||
    dashboardView?.style.display !== "block"
  ) {
    finishRefresh();
    return;
  }

  const failedMetrics = [];
  const resultError = (result) =>
    result.status === "rejected"
      ? result.reason
      : result.value?.error ||
        (!result.value?.data ? new Error("ไม่มีข้อมูล") : null);

  const totalsError =
    fiveSales.status === "rejected" ? fiveSales.reason : null;
  if (totalsError) {
    failedMetrics.push("ยอดขายวันนี้");
    console.error("โหลดแดชบอร์ดยอดขายไม่สำเร็จ", totalsError);
  } else {
    const latest = fiveSales.value.at(-1);
    todaySales = latest.sales;
    todayCash = latest.cash;
    todayQr = latest.qr;
    todayWallet = latest.wallet;
  }

  const debtsError = resultError(debts);
  if (debtsError) {
    failedMetrics.push("รายการค้างชำระ");
    console.error("โหลดแดชบอร์ดรายการค้างไม่สำเร็จ", debtsError);
  } else {
    for (const d of debts.value.data) {
      const total = Number(d.total_amount || 0);
      const paid = Number(d.amount_paid || 0);
      if (total > paid) {
        debtCount++;
        debtBalance += total - paid;
      }
    }
  }

  const walletsError = resultError(wallets);
  if (walletsError) {
    failedMetrics.push("เครดิตลูกค้า");
    console.error("โหลดแดชบอร์ดเครดิตลูกค้าไม่สำเร็จ", walletsError);
  } else {
    for (const w of wallets.value.data) {
      const bal = Number(w.balance || 0);
      if (bal > 0) {
        walletCount++;
        walletBalance += bal;
      }
    }
  }

  const unavailable =
    '<span class="stat-value">โหลดไม่ได้</span><span class="stat-sub">กดรีเฟรชเพื่อลองอีกครั้ง</span>';
  const salesContent = totalsError
    ? unavailable
    : `<div class="stat-value">${walletMoney(
        todaySales,
      )}</div><div class="stat-sub">เงินสด ${walletMoney(
        todayCash,
      )} · QR ${walletMoney(todayQr)} · เครดิต ${walletMoney(
        todayWallet,
      )}</div>${dashboardFiveDayChart(fiveSales.value)}`;
  const debtsContent = debtsError
    ? unavailable
    : `<span class="stat-value">${debtCount} รายการ</span><span class="stat-sub">ค้างทั้งหมด ${walletMoney(
        debtBalance,
      )}</span>`;
  const walletsContent = walletsError
    ? unavailable
    : `<span class="stat-value">${walletMoney(
        walletBalance,
      )}</span><span class="stat-sub">${walletCount} บัญชี</span>`;
  statsBox.innerHTML = `
    <div class="stat-card sales-chart-card">${salesContent}<div class="stat-label">ยอดขายวันนี้ · 5 วันย้อนหลัง</div></div>
    <button type="button" class="stat-card stat-card-action" aria-label="ดูรายละเอียดรายการค้างชำระ ${debtsError ? "" : `${debtCount} รายการ ยอดค้าง ${walletMoney(debtBalance)}`}" onclick="showView('debts')">${debtsContent}<span class="stat-label">รายการค้างชำระ</span></button>
    <button type="button" class="stat-card stat-card-action" aria-label="ดูรายละเอียดเครดิตลูกค้า ${walletsError ? "" : `${walletMoney(walletBalance)} ${walletCount} บัญชี`}" onclick="showView('wallet')">${walletsContent}<span class="stat-label">เครดิตลูกค้าคงเหลือ</span></button>
    <button type="button" class="stat-card stat-card-action" aria-label="ดูรายละเอียดสินค้าในร้าน ${products.length} รายการ" onclick="showView('manage')"><span class="stat-value">${products.length} รายการ</span><span class="stat-label">สินค้าในร้าน</span><span class="stat-sub">พร้อมขายหน้าร้าน</span></button>
  `;
  noteBox.textContent = failedMetrics.length
    ? "โหลดข้อมูลไม่สำเร็จ: " +
      failedMetrics.join(", ") +
      " · กดรีเฟรชเพื่อลองอีกครั้ง"
    : "อัปเดตเมื่อ " +
      new Date().toLocaleTimeString("th-TH", {
        timeZone: "Asia/Bangkok",
        hour: "2-digit",
        minute: "2-digit",
      }) +
      " น. · ดูรายละเอียดได้ที่เมนูแต่ละรายการ";
  finishRefresh();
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
    resetPaymentSlip();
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
async function showDebtQr(ids, balance) {
  if (!canManage() || !ids.length) return;
  let amount = Number(balance);
  if (!Number.isFinite(amount) || amount <= 0) {
    toast("ยอดค้างไม่ถูกต้อง");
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
    resetPaymentSlip();
    window.pendingQrPayment = { ids, balance: amount, amount };
    document.getElementById("paymentQrModal").style.display = "flex";
  } catch (e) {
    console.error(e);
    toast("สร้าง QR ไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง");
  }
}
function closePaymentQr() {
  document.getElementById("paymentQrModal").style.display = "none";
  window.pendingQrPayment = null;
  resetPaymentSlip();
}

const SHARE_PAYEE = "กรุงไทย · สุดสุดา ดีบาง";
const SHARE_PROMPTPAY = "063-516-0908";
function debtShareSales(group) {
  return (group.sales || []).map((d) => ({
    date: new Date(d.created_at).toLocaleDateString("th-TH"),
    dueDate: d.due_date || "ไม่ระบุ",
    items: (Array.isArray(d.items) ? d.items : []).map((i) => ({
      name: String(i.name ?? ""),
      qty: Number(i.qty || 1),
      line: Number(
        i.line_total ?? Number(i.price || i.unit_price) * Number(i.qty || 1),
      ),
    })),
    total: Number(d.total_amount),
    paid: Number(d.amount_paid),
    due: Math.max(0, Number(d.total_amount) - Number(d.amount_paid)),
  }));
}
function debtShareText(group) {
  let lines = [`รายการค้างชำระ · ${group.name}`, ""];
  for (const s of debtShareSales(group)) {
    lines.push(`${s.date} · นัด ${s.dueDate}`);
    for (const i of s.items)
      lines.push(`  ${i.name} × ${i.qty} = ${walletMoney(i.line)}`);
    lines.push(
      `  ยอดครั้งนี้ ${walletMoney(s.total)} · จ่ายแล้ว ${walletMoney(s.paid)} · ค้าง ${walletMoney(s.due)}`,
    );
    lines.push("");
  }
  lines.push(`ยอดค้างทั้งหมด ${walletMoney(group.balance)}`);
  lines.push(`ชำระผ่าน PromptPay ${SHARE_PROMPTPAY} (${SHARE_PAYEE})`);
  lines.push("สแกน QR ที่แนบเพื่อชำระตามยอดค้าง");
  return lines.join("\n");
}
function drawRoundedBox(ctx, x, y, width, height, radius, fill, stroke) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}
function drawFittedText(ctx, text, x, y, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) {
    ctx.fillText(text, x, y);
    return;
  }
  let cut = text;
  while (cut.length > 1 && ctx.measureText(cut + "…").width > maxWidth)
    cut = cut.slice(0, -1);
  ctx.fillText(cut + "…", x, y);
}
async function debtShareImage(group) {
  await loadQrGenerator();
  const amount = Number(group.balance);
  const qr = window.qrcode(0, "M");
  qr.addData(promptPayPayload(amount));
  qr.make();
  const sales = debtShareSales(group);
  const width = 720,
    pad = 32,
    scale = 2,
    itemLine = 30,
    saleGap = 14,
    qrBoxHeight = 390;
  const font = '"Noto Sans Thai", "Leelawadee UI", system-ui, sans-serif';
  let bodyHeight = 0;
  for (const s of sales)
    bodyHeight += 48 + Math.max(1, s.items.length) * itemLine + 34 + saleGap;
  const height = 148 + 24 + bodyHeight + 96 + qrBoxHeight + 40;
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  ctx.fillStyle = "#f2f7f4";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#176b4b";
  ctx.fillRect(0, 0, width, 126);
  ctx.fillStyle = "#d9f2e4";
  ctx.font = `600 17px ${font}`;
  ctx.fillText("ใบแจ้งรายการค้างชำระ", pad, 38);
  ctx.fillStyle = "#ffffff";
  ctx.font = `700 30px ${font}`;
  drawFittedText(ctx, group.name, pad, 78, width - pad * 2);
  ctx.font = `400 15px ${font}`;
  ctx.fillStyle = "#d9f2e4";
  ctx.fillText(
    `ออกเมื่อ ${new Date().toLocaleDateString("th-TH")} · PromptPay ${SHARE_PROMPTPAY}`,
    pad,
    106,
  );
  let y = 148;
  ctx.textBaseline = "alphabetic";
  for (const s of sales) {
    const cardHeight = 48 + Math.max(1, s.items.length) * itemLine + 34;
    drawRoundedBox(ctx, pad, y, width - pad * 2, cardHeight, 16, "#ffffff", "#dce8df");
    ctx.font = `600 17px ${font}`;
    ctx.fillStyle = "#21382c";
    drawFittedText(
      ctx,
      `${s.date} · นัด ${s.dueDate}`,
      pad + 18,
      y + 32,
      width - pad * 2 - 160,
    );
    ctx.textAlign = "right";
    ctx.fillStyle = "#176b4b";
    ctx.fillText(`ค้าง ${walletMoney(s.due)}`, width - pad - 18, y + 32);
    ctx.textAlign = "left";
    ctx.font = `400 16px ${font}`;
    ctx.fillStyle = "#40564a";
    let lineY = y + 64;
    if (!s.items.length) {
      drawFittedText(ctx, "ไม่มีรายการสินค้า", pad + 30, lineY, width - pad * 2 - 60);
      lineY += itemLine;
    } else {
      for (const i of s.items) {
        drawFittedText(
          ctx,
          `${i.name} × ${i.qty} = ${walletMoney(i.line)}`,
          pad + 30,
          lineY,
          width - pad * 2 - 60,
        );
        lineY += itemLine;
      }
    }
    ctx.font = `400 14px ${font}`;
    ctx.fillStyle = "#53655b";
    ctx.fillText(
      `ยอดครั้งนี้ ${walletMoney(s.total)} · จ่ายแล้ว ${walletMoney(s.paid)}`,
      pad + 18,
      y + cardHeight - 14,
    );
    y += cardHeight + saleGap;
  }
  drawRoundedBox(ctx, pad, y, width - pad * 2, 76, 16, "#e1f2e8", "#b9dbc7");
  ctx.font = `600 17px ${font}`;
  ctx.fillStyle = "#21382c";
  ctx.fillText("ยอดค้างทั้งหมด", pad + 20, y + 45);
  ctx.textAlign = "right";
  ctx.font = `800 30px ${font}`;
  ctx.fillStyle = "#176b4b";
  ctx.fillText(walletMoney(amount), width - pad - 20, y + 50);
  ctx.textAlign = "left";
  y += 96;
  drawRoundedBox(ctx, pad, y, width - pad * 2, qrBoxHeight, 18, "#ffffff", "#dce8df");
  const modules = qr.getModuleCount();
  const cell = Math.max(4, Math.floor(256 / modules));
  const qrPixels = modules * cell;
  const qrX = Math.round((width - qrPixels) / 2);
  const qrY = y + 18;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(qrX - 12, qrY - 12, qrPixels + 24, qrPixels + 24);
  ctx.fillStyle = "#000000";
  for (let row = 0; row < modules; row++)
    for (let col = 0; col < modules; col++)
      if (qr.isDark(row, col))
        ctx.fillRect(qrX + col * cell, qrY + row * cell, cell, cell);
  ctx.textAlign = "center";
  ctx.font = `700 18px ${font}`;
  ctx.fillStyle = "#176b4b";
  ctx.fillText(`สแกนชำระ ${walletMoney(amount)}`, width / 2, qrY + qrPixels + 40);
  ctx.font = `600 16px ${font}`;
  ctx.fillStyle = "#21382c";
  ctx.fillText(SHARE_PAYEE, width / 2, qrY + qrPixels + 68);
  ctx.font = `400 14px ${font}`;
  ctx.fillStyle = "#53655b";
  ctx.fillText(`PromptPay ${SHARE_PROMPTPAY} · ตรวจยอดก่อนยืนยัน`, width / 2, qrY + qrPixels + 92);
  ctx.textAlign = "left";
  return canvas.toDataURL("image/png");
}
async function shareDebtGroup(gi) {
  if (!canManage()) return;
  const group = core.debts(debtRows)[gi];
  if (!group || Number(group.balance) <= 0) {
    toast("ไม่มีรายการค้างสำหรับกลุ่มนี้");
    return;
  }
  try {
    const dataUrl = await debtShareImage(group);
    const date = new Date().toISOString().slice(0, 10);
    window.shareDebtPayload = {
      title: `รายการค้างชำระ · ${group.name}`,
      text: debtShareText(group),
      dataUrl,
      fileName: `${String(group.name).replace(/[\\/:*?"<>|]/g, "")}-รายการค้าง-${date}.png`,
    };
    document.getElementById("shareDebtImage").src = dataUrl;
    document.getElementById("shareDebtModal").style.display = "flex";
  } catch (error) {
    console.error(error);
    toast("สร้างภาพแชร์ไม่สำเร็จ กรุณาลองอีกครั้ง");
  }
}
function closeShareDebtModal() {
  document.getElementById("shareDebtModal").style.display = "none";
}
function debtShareFile(dataUrl, fileName) {
  const binary = atob(dataUrl.split(",")[1]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], fileName, { type: "image/png" });
}
async function copyDebtShareText() {
  const payload = window.shareDebtPayload;
  if (!payload) return;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(payload.text);
    } else {
      const area = document.createElement("textarea");
      area.value = payload.text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      if (!document.execCommand("copy")) throw new Error("copy failed");
      area.remove();
    }
    toast("คัดลอกข้อความรายการแล้ว");
  } catch (error) {
    toast("คัดลอกไม่ได้ กรุณาดาวน์โหลดรูปแทน");
  }
}
function downloadDebtShareImage() {
  const payload = window.shareDebtPayload;
  if (!payload) return;
  const link = document.createElement("a");
  link.href = payload.dataUrl;
  link.download = payload.fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
}
async function shareDebtImageFile() {
  const payload = window.shareDebtPayload;
  if (!payload) return;
  try {
    const file = debtShareFile(payload.dataUrl, payload.fileName);
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({
        title: payload.title,
        files: [file],
      });
      return;
    }
    // เบราว์เซอร์ที่แชร์ไฟล์ภาพไม่ได้ จะไม่แชร์ข้อความตัวอักษรออกไป ใช้ปุ่มดาวน์โหลด/คัดลอกในหน้าต่างแทน
    await copyDebtShareText();
    toast("อุปกรณ์นี้แชร์รูปไม่ได้ คัดลอกข้อความให้แล้ว ดาวน์โหลดรูปเพื่อส่งต่อ");
  } catch (error) {
    if (error?.name !== "AbortError") {
      console.error(error);
      toast("แชร์ไม่สำเร็จ ลองดาวน์โหลดรูปแล้วส่งแทน");
    }
  }
}
async function handleQrConfirmation() {
  let p = window.pendingQrPayment;
  if (!p) return;
  if (p.mode === "wallet-topup") {
    if (!canManage()) {
      toast("เข้าสู่ระบบในฐานะเจ้าของร้านหรือผู้ช่วยก่อน");
      return;
    }
    let { data, error } = await reliableRpc("top_up_customer_wallet", {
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
  if (await submitDebtPayment(p.ids, Number(p.amount), "qr")) closePaymentQr();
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
  const authVersion = accountVersion;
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
  if (authVersion !== accountVersion || !canManage()) return;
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
    let { data, error } = await reliableRpc("top_up_customer_wallet", {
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
    resetPaymentSlip();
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
    resetPaymentSlip();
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
  renderCart();
  try {
    let { data, error } = await reliableRpc("complete_customer_wallet_sale", {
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
    renderCart();
    if (cashButton) cashButton.disabled = !selectedWalletForPayment;
    if (qrButton) qrButton.disabled = !selectedWalletForPayment;
  }
}
async function recordFullCashPayment(ids, balance) {
  await submitDebtPayment(ids, Number(balance), "cash");
}
async function recordPayment(id) {
  const input = document.getElementById("pay-" + id);
  await submitDebtPayment([id], Number(input?.value), "cash");
}
async function recordSplitPayment(id, participantIndex, maxAmount) {
  const input = document.getElementById(
    `split-pay-${id}-${participantIndex}`,
  );
  const amount = Number(input?.value);
  if (!validMoney(amount) || amount <= 0 || amount > Number(maxAmount)) {
    toast("กรอกยอดรับชำระของสมาชิกให้ถูกต้อง");
    return;
  }
  if (debtPaymentBusy || !canManage()) return;
  debtPaymentBusy = true;
  try {
    const { error } = await reliableRpc("receive_split_credit_payment", {
      p_sale_id: id,
      p_participant_index: participantIndex,
      p_amount: amount,
      p_method: "cash",
      p_request_id: newWalletRequestId(),
    });
    if (error) throw error;
    await loadDebts();
    toast("บันทึกรับชำระสมาชิกแล้ว");
  } catch (error) {
    console.error(error);
    toast(paymentError(error));
  } finally {
    debtPaymentBusy = false;
  }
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
    stream
      .getTracks()
      .forEach((track) =>
        track.addEventListener("ended", stopCamera, { once: true }),
      );
    const cameraPanel = document.getElementById("cameraPanel");
    if (cameraPanel) cameraPanel.style.display = "block";
    document.getElementById("cameraViewport").style.display = "grid";
    let v = document.getElementById("video");
    v.srcObject = stream;
    v.style.display = "block";
    document.getElementById("placeholder").style.display = "none";
    if (button) {
      const label = document.getElementById("cameraBtnLabel");
      if (label) label.textContent = "ปิดกล้อง";
      else button.textContent = "ปิดกล้อง";
      button.classList.remove("primary");
      button.classList.add("ghost");
    }
    updateHomeEmptyGuide();
    warmVisionModel();
  } catch (e) {
    toast("เปิดกล้องไม่ได้ กรุณาอนุญาตการใช้กล้องหรือเปิดผ่าน localhost/https");
  } finally {
    if (button) button.disabled = false;
  }
}
function stopCamera() {
  imageSearchVersion++;
  pendingEmbedding = null;
  correctingImage = false;
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
  document.getElementById("video").style.display = "none";
  document.getElementById("placeholder").style.display = "block";
  document.getElementById("cameraViewport").style.display = "none";
  const cameraPanel = document.getElementById("cameraPanel");
  if (cameraPanel) cameraPanel.style.display = "none";
  let button = document.getElementById("cameraToggleBtn");
  if (button) {
    const label = document.getElementById("cameraBtnLabel");
    if (label) label.textContent = "เปิดกล้อง";
    else button.textContent = "เปิดกล้อง";
    button.classList.remove("ghost");
    button.classList.add("primary");
  }
  updateHomeEmptyGuide();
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
      return `<div class="candidate ${selected ? "search-selected" : ""}" onclick="selectAiCandidate(${p.id})">${p.img ? `<img src="${safe(p.img)}" alt="">` : ""}<span><strong>${safe(p.name)}</strong><small>${safe(p.detail || "")}</small></span><b>฿${Number(p.price).toLocaleString()}</b>${selected ? `<button class="primary search-confirm" onclick="event.stopPropagation();confirmProduct(${p.id})">ยืนยันสินค้า</button>` : ""}</div>`;
    })
    .join(
      "",
    )}</div><button class="ghost" style="margin-top:8px" onclick="continueCorrection()">ค้นหาสินค้าที่ถูกต้อง</button></div>`;
  updateHomeEmptyGuide();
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
  dismissResult();
  const searchVersion = ++imageSearchVersion;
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
    for (let p of catalog) {
      let refs = p.images?.length ? p.images : p.img ? [p.img] : [];
      if (!refs.length) continue;
      for (let i = 0; i < refs.length; i++) {
        try {
          const key = await imageReferenceKey(refs[i]);
          let vector = embeddingCache.get(key) || (await readEmbedding(key));
          if (!vector) {
            vector = await imageEmbedding(refs[i]);
            await writeEmbedding(key, vector);
          }
          embeddingCache.set(key, vector);
          candidates.push({ product: p, productId: Number(p.id), vector });
        } catch (error) {
          console.warn("Skipping unreadable product image", p.id);
        }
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
    if (searchVersion !== imageSearchVersion) return;
    pendingEmbedding = query;
    showCandidates(scored);
    status.textContent = "พบสินค้าที่ใกล้เคียง กรุณาตรวจสอบและยืนยัน";
  } catch (e) {
    pendingEmbedding = null;
    console.error(e);
    document.getElementById("aiStatus").textContent = "";
    toast("วิเคราะห์ภาพไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองใหม่");
  } finally {
    imageSearchBusy = false;
  }
}
function exportProductsOnly() {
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

let paymentSlip = null,
  slipPhotoBusy = false,
  slipPhotoVersion = 0,
  slipPreviewUrl = null;
let slipDbPromise = null;
async function slipStore(operation, key, value) {
  if (!slipDbPromise)
    slipDbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open("shop-payment-proofs", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("slips");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch((error) => {
      slipDbPromise = null;
      throw error;
    });
  const db = await slipDbPromise;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(
      "slips",
      operation === "get" ? "readonly" : "readwrite",
    );
    const store = transaction.objectStore("slips");
    const request =
      operation === "get"
        ? store.get(key)
        : operation === "put"
          ? store.put(value, key)
          : store.delete(key);
    let result;
    request.onsuccess = () => {
      result = request.result;
    };
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () =>
      reject(transaction.error || new Error("Image storage failed"));
  });
}
function resetPaymentSlip() {
  slipPhotoVersion++;
  paymentSlip = null;
  slipPhotoBusy = false;
  if (slipPreviewUrl) URL.revokeObjectURL(slipPreviewUrl);
  slipPreviewUrl = null;
  const preview = document.getElementById("qrSlipPreview");
  preview.removeAttribute("src");
  preview.hidden = true;
  document.getElementById("qrSlipStatus").textContent =
    "ถ่ายหรือเลือกรูปสลิป แล้วตรวจยอดเงินเข้าก่อนยืนยัน";
  for (const id of ["qrSlipCamera", "qrSlipFile"])
    document.getElementById(id).value = "";
}
async function selectPaymentSlip(input) {
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  const version = ++slipPhotoVersion;
  paymentSlip = null;
  slipPhotoBusy = true;
  if (slipPreviewUrl) URL.revokeObjectURL(slipPreviewUrl);
  slipPreviewUrl = null;
  document.getElementById("qrSlipPreview").hidden = true;
  document.getElementById("qrSlipPreview").removeAttribute("src");
  const status = document.getElementById("qrSlipStatus");
  status.textContent = "กำลังเตรียมภาพสลิป…";
  try {
    if (
      file.size > 20 * 1024 * 1024 ||
      !/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)
    )
      throw new Error("invalid photo");
    const url = URL.createObjectURL(file);
    let image;
    try {
      image = await new Promise((resolve, reject) => {
        const img = new Image(),
          timer = setTimeout(() => reject(new Error("Image timeout")), 15000);
        img.onload = () => {
          clearTimeout(timer);
          resolve(img);
        };
        img.onerror = () => {
          clearTimeout(timer);
          reject(new Error("Image unreadable"));
        };
        img.src = url;
      });
    } finally {
      URL.revokeObjectURL(url);
    }
    const scale = Math.min(
      1,
      1600 / image.naturalWidth,
      4096 / image.naturalHeight,
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    let blob;
    for (const quality of [0.88, 0.76, 0.62]) {
      blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality),
      );
      if (blob && blob.size <= 1048576) break;
    }
    if (!blob || blob.size > 1048576) throw new Error("Image too large");
    const hash = await crypto.subtle.digest(
      "SHA-256",
      await blob.arrayBuffer(),
    );
    const digest = Array.from(new Uint8Array(hash), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    await slipStore("put", digest, blob);
    if (version !== slipPhotoVersion) return;
    paymentSlip = { digest };
    if (slipPreviewUrl) URL.revokeObjectURL(slipPreviewUrl);
    slipPreviewUrl = URL.createObjectURL(blob);
    const preview = document.getElementById("qrSlipPreview");
    preview.src = slipPreviewUrl;
    preview.hidden = false;
    status.textContent = "แนบสลิปแล้ว · ตรวจยอดเงินเข้าจริงก่อนยืนยัน";
  } catch (error) {
    if (version === slipPhotoVersion)
      status.textContent = "เตรียมสลิปไม่ได้ กรุณาใช้รูป JPG, PNG หรือถ่ายใหม่";
  } finally {
    if (version === slipPhotoVersion) slipPhotoBusy = false;
  }
}
async function uploadPendingSlip(pending) {
  const prepared = await cloud.rpc("prepare_shop_slip", {
    p_request_id: pending.args.p_request_id,
    p_digest: pending.slip.digest,
    p_device_token: localStorage.getItem("shop-device-token"),
  });
  if (prepared.error) throw prepared.error;
  const plan = prepared.data;
  if (!plan.uploaded) {
    const image = await slipStore("get", pending.slip.digest);
    if (!image) throw new Error("slip photo unavailable");
    const uploaded = await cloud.storage
      .from("shop-payment-slips")
      .upload(plan.path, image, { contentType: "image/jpeg", upsert: false });
    if (uploaded.error) {
      // A lost upload response may leave the file saved already.
      const recheck = await cloud.rpc("prepare_shop_slip", {
        p_request_id: pending.args.p_request_id,
        p_digest: pending.slip.digest,
        p_device_token: localStorage.getItem("shop-device-token"),
      });
      if (recheck.error || !recheck.data?.uploaded) throw uploaded.error;
    }
  }
  return plan.path;
}
async function openStoredSlip(eventKey) {
  if (!canManage()) return;
  const version = accountVersion;
  const { data: path, error } = await cloud.rpc("get_shop_payment_slip", {
    p_event_key: eventKey,
  });
  if (error) return toast("เปิดสลิปไม่สำเร็จ กรุณาลองอีกครั้ง");
  if (!path) return toast("รายการเดิมนี้ยังไม่มีภาพสลิป");
  const signed = await cloud.storage
    .from("shop-payment-slips")
    .createSignedUrl(path, 60);
  if (signed.error) return toast("เปิดสลิปไม่สำเร็จ กรุณาลองอีกครั้ง");
  if (version !== accountVersion || !canManage()) return;
  document.getElementById("storedSlipImage").src = signed.data.signedUrl;
  document.getElementById("storedSlipModal").style.display = "flex";
}
function closeStoredSlip() {
  document.getElementById("storedSlipModal").style.display = "none";
  document.getElementById("storedSlipImage").removeAttribute("src");
}
document.getElementById("historyList").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-slip-event]");
  if (button) openStoredSlip(button.dataset.slipEvent);
});

let learningSyncBusy = false;
let accountVersion = 0,
  dashboardVersion = 0,
  lastProductSync = 0,
  refreshBusy = false,
  activeView = "scan",
  sharedRefreshTokens = new Set(),
  dashboardRefreshTokens = new Set();
let correctingImage = false,
  imageSearchVersion = 0,
  debtRows = [];
let paymentSending = false;

function pairShopTerminal() {
  const token = window.prompt(
    "กรอกรหัสเครื่องขายที่เจ้าของร้านส่งให้ เครื่องนี้จะรับเงินสดและ QR ได้โดยไม่ต้องเข้าสู่ระบบ",
  );
  if (!token || !/^[a-f0-9]{64}$/.test(token.trim())) return;
  localStorage.setItem("shop-device-token", token.trim());
  toast("เก็บรหัสเครื่องขายแล้ว ระบบจะตรวจสิทธิ์เมื่อบันทึกรายการ");
}
async function createShopTerminal() {
  if (cloudRole !== "owner") return;
  const name = document.getElementById("terminalName").value.trim();
  if (!name) return toast("กรอกชื่อเครื่อง เช่น มือถือพนักงาน");
  const { data, error } = await cloud.rpc("create_shop_terminal", {
    p_name: name,
  });
  if (error) return toast("สร้างรหัสเครื่องขายไม่สำเร็จ");
  document.getElementById("terminalCode").value = data.token;
  document.getElementById("terminalCodeBox").hidden = false;
  await renderTerminals();
}
async function renderTerminals() {
  document.getElementById("terminalManager").hidden = cloudRole !== "owner";
  if (cloudRole !== "owner") return;
  const version = accountVersion;
  const { data, error } = await cloud.rpc("list_shop_terminals");
  if (error || version !== accountVersion || cloudRole !== "owner") return;
  const box = document.getElementById("terminalList");
  box.replaceChildren();
  for (const terminal of data || []) {
    const row = document.createElement("div");
    row.className = "row";
    const label = document.createElement("span");
    label.textContent =
      terminal.name + (terminal.active ? " · ใช้งานได้" : " · ระงับแล้ว");
    row.append(label);
    if (terminal.active) {
      const button = document.createElement("button");
      button.className = "ghost";
      button.textContent = "ระงับเครื่อง";
      button.onclick = async () => {
        if (!window.confirm("ระงับสิทธิ์เครื่อง " + terminal.name + " หรือไม่?"))
          return;
        const { error } = await cloud.rpc("disable_shop_terminal", {
          p_id: terminal.id,
        });
        if (error) toast("ระงับเครื่องไม่สำเร็จ");
        else renderTerminals();
      };
      row.append(button);
    }
    box.append(row);
  }
}

function readStored(storage, key, fallback) {
  try {
    return JSON.parse(storage.getItem(key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}
function clearPendingTransaction(requestId) {
  const pending = getPendingTransaction();
  if (pending?.args.p_request_id === requestId) {
    localStorage.removeItem("shop-pending-transaction");
    if (pending.slip) slipStore("delete", pending.slip.digest).catch(() => {});
  }
}
function restartPaymentRequestIds() {
  checkoutAttempt = null;
  creditAttempt = null;
  walletTopupRequestId = null;
  debtRequests.clear();
  if (selectedWalletForPayment)
    selectedWalletForPayment.requestId = newWalletRequestId();
  if (window.pendingQrPayment?.requestId)
    window.pendingQrPayment.requestId = newWalletRequestId();
}
async function shopFetch(input, options = {}) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (options.signal?.aborted) abort();
  options.signal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, 25000);
  try {
    return await fetch(input, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", abort);
  }
}
function getPendingTransaction() {
  const p = readStored(localStorage, "shop-pending-transaction", null);
  return p?.operation && p.args?.p_request_id ? p : null;
}
function renderRecovery() {
  const panel = document.getElementById("paymentRecovery");
  const pending = getPendingTransaction();
  panel.hidden = !pending;
  document.getElementById("reviewPendingBtn").hidden = cloudRole !== "owner";
  if (pending)
    document.getElementById("paymentRecoveryText").textContent =
      "มีรายการรับเงินรอตรวจสอบจาก " +
      new Date(pending.createdAt).toLocaleString("th-TH") +
      " กรุณาตรวจสอบรายการเดิมก่อนรับเงินรายการถัดไป";
}
function transactionSignature(operation, args) {
  const copy = { ...args };
  delete copy.p_request_id;
  return JSON.stringify([operation, copy]);
}
function transactionUsesQr(operation, args) {
  return (
    (args.p_method === "qr" && operation !== "record_credit_sale") ||
    (["record_credit_sale", "record_split_credit_sale"].includes(operation) &&
      args.p_paid > 0 &&
      args.p_method === "qr") ||
    args.p_payment_method === "qr" ||
    (args.p_remaining_method === "qr" &&
      args.p_total_amount > args.p_wallet_amount)
  );
}
async function reliableRpc(operation, args) {
  if (navigator.locks)
    return navigator.locks.request(
      "shop-payment",
      { ifAvailable: true },
      (lock) =>
        lock
          ? sendReliableRpc(operation, args)
          : { error: { message: "pending transaction in another tab" } },
    );
  return sendReliableRpc(operation, args);
}
async function sendReliableRpc(operation, args) {
  if (paymentSending) return { error: { message: "pending transaction" } };
  paymentSending = true;
  try {
    let pending = getPendingTransaction();
    const signature = transactionSignature(operation, args);
    if (pending && pending.signature !== signature)
      return { error: { message: "pending transaction" } };
    const usesQr = transactionUsesQr(operation, args);
    const reference = pending?.reference || "";
    if (
      usesQr &&
      !pending?.slip &&
      !reference &&
      (!paymentSlip || slipPhotoBusy)
    )
      return { error: { message: "payment slip required" } };
    if (!pending) {
      pending = {
        operation,
        args: structuredClone(args),
        signature,
        reference,
        slip: usesQr ? { ...paymentSlip } : null,
        createdAt: new Date().toISOString(),
        ownerId: cloudUser?.id || null,
        cart: cart.map(({ img, ...item }) => item),
      };
      try {
        localStorage.setItem(
          "shop-pending-transaction",
          JSON.stringify(pending),
        );
        if (!getPendingTransaction()) throw new Error("Storage failed");
      } catch {
        return {
          error: {
            message: "เครื่องนี้เก็บรายการรอตรวจสอบไม่ได้ กรุณาเปิดพื้นที่จัดเก็บแล้วลองใหม่",
          },
        };
      }
    }
    renderRecovery();
    let response;
    if (pending.slip) {
      const path = await uploadPendingSlip(pending);
      response = await cloud.rpc("submit_shop_slip_transaction", {
        p_operation: pending.operation,
        p_parameters: pending.args,
        p_slip_path: path,
        p_device_token: localStorage.getItem("shop-device-token"),
      });
    } else {
      response = await cloud.rpc("submit_shop_transaction", {
        p_operation: pending.operation,
        p_parameters: pending.args,
        p_reference: pending.reference || null,
        p_device_token: localStorage.getItem("shop-device-token"),
      });
    }
    if (response.error?.message?.includes("slip already used")) {
      clearPendingTransaction(pending.args.p_request_id);
      restartPaymentRequestIds();
    } else if (!response.error)
      clearPendingTransaction(pending.args.p_request_id);
    else if (
      response.error.code?.startsWith("22") ||
      response.error.code === "P0001"
    ) {
      if (!pending.reference && !pending.slip)
        clearPendingTransaction(pending.args.p_request_id);
    }
    return response;
  } catch (error) {
    if (error?.message?.includes("slip already used")) {
      const failed = getPendingTransaction();
      if (failed) clearPendingTransaction(failed.args.p_request_id);
      restartPaymentRequestIds();
    }
    return { error };
  } finally {
    paymentSending = false;
    renderRecovery();
  }
}
async function recoverPendingPayment() {
  if (paymentSending || !cloud) return;
  const pending = getPendingTransaction();
  if (!pending) return;
  try {
    const status = await cloud.rpc("shop_transaction_status", {
      p_request_id: pending.args.p_request_id,
    });
    if (status.error) throw status.error;
    if (!status.data?.recorded) {
      const result = await reliableRpc(pending.operation, pending.args);
      if (result.error) throw result.error;
    } else clearPendingTransaction(pending.args.p_request_id);
    if (
      [
        "record_shop_sale",
        "record_credit_sale",
        "record_split_credit_sale",
        "complete_customer_wallet_sale",
      ].includes(pending.operation)
    ) {
      if (
        JSON.stringify(cart.map(({ img, ...item }) => item)) ===
        JSON.stringify(pending.cart)
      )
        cart = [];
      renderCart();
    }
    if (pending.operation === "top_up_customer_wallet")
      document.getElementById("walletTopupAmount").value = "";
    renderRecovery();
    toast("ตรวจสอบแล้ว ฐานข้อมูลบันทึกรายการเดิมสำเร็จ");
  } catch (error) {
    toast(paymentError(error));
  }
}
async function reviewPendingPayment() {
  if (cloudRole !== "owner" || paymentSending) return;
  const pending = getPendingTransaction();
  if (!pending) return;
  const status = await cloud.rpc("shop_transaction_status", {
    p_request_id: pending.args.p_request_id,
  });
  if (status.error) return toast("ตรวจสถานะไม่สำเร็จ กรุณาลองอีกครั้ง");
  if (status.data?.recorded) return recoverPendingPayment();
  const reason = window.prompt(
    "ตรวจประวัติและยอดเงินในธนาคารก่อน แล้วระบุผลการตรวจสอบหรือการคืนเงินเพื่อปิดรายการนี้",
  );
  if (!reason || reason.trim().length < 5) return;
  const { error } = await cloud.rpc("review_shop_transaction", {
    p_request_id: pending.args.p_request_id,
    p_reason: reason,
    p_attempt: pending,
  });
  if (error) return toast("บันทึกผลตรวจสอบไม่สำเร็จ กรุณาลองอีกครั้ง");
  clearPendingTransaction(pending.args.p_request_id);
  restartPaymentRequestIds();
  renderRecovery();
  toast("เก็บผลตรวจสอบไว้ในฐานข้อมูลแล้ว");
}
function clearPrivateViews() {
  dashboardVersion++;
  historyVersion++;
  historyRows = [];
  historyCursor = null;
  historyRange = null;
  debtRows = [];
  selectedWalletForPayment = null;
  resetPaymentSlip();
  closeStoredSlip();
  for (const id of [
    "creditName",
    "creditDue",
    "creditPaid",
    "walletTopupName",
    "walletTopupAmount",
    "walletPayName",
  ])
    if (document.getElementById(id)) document.getElementById(id).value = "";
  splitParticipants = ["", ""];
  if (document.getElementById("creditSplitEnabled")) {
    document.getElementById("creditSplitEnabled").checked = false;
    toggleCreditSplit(false);
  }
  for (const id of [
    "creditSummary",
    "walletPaySummary",
    "walletPayBalance",
    "customerNameSuggestions",
    "walletTopupSuggestions",
  ])
    document.getElementById(id)?.replaceChildren();
  for (const id of [
    "historyList",
    "historyTotals",
    "dashboardStats",
    "dashboardNote",
    "debtList",
    "walletDirectory",
    "walletPaySuggestions",
    "staffList",
    "terminalList",
  ]) {
    document.getElementById(id)?.replaceChildren();
  }
  for (const id of ["walletPayModal", "paymentQrModal", "creditModal"]) {
    if (document.getElementById(id))
      document.getElementById(id).style.display = "none";
  }
  document.getElementById("terminalCode").value = "";
  document.getElementById("terminalCodeBox").hidden = true;
  showView("scan");
}
function setSharedRefreshState(loading, token) {
  const button = document.getElementById("sharedRefreshBtn");
  if (!button) return;
  if (loading) sharedRefreshTokens.add(token);
  else sharedRefreshTokens.delete(token);
  const isLoading = sharedRefreshTokens.size > 0;
  button.classList.toggle("is-loading", isLoading);
  button.setAttribute("aria-busy", String(isLoading));
  button.disabled = isLoading;
}
function cancelDashboardRefreshStates() {
  for (const token of dashboardRefreshTokens) {
    setSharedRefreshState(false, token);
  }
  dashboardRefreshTokens.clear();
}
async function refreshCurrentView() {
  if (refreshBusy) return;
  if (navigator.onLine === false) {
    syncStatus("ออฟไลน์ · เชื่อมต่ออินเทอร์เน็ตก่อนรีเฟรช");
    return;
  }
  if (activeView === "scan" || activeView === "manage") {
    await refreshShop();
    return;
  }
  if (!canManage()) {
    toast("เข้าสู่ระบบด้วยบัญชีเจ้าของร้านหรือผู้ช่วยก่อน");
    openLogin();
    return;
  }
  const refreshToken = Symbol("view-refresh");
  refreshBusy = true;
  setSharedRefreshState(true, refreshToken);
  try {
    switch (activeView) {
      case "debts":
        await loadDebts();
        break;
      case "history":
        await loadHistory();
        break;
      case "wallet":
        await loadWalletDirectory();
        break;
      case "dashboard":
        await renderDashboard(false);
        break;
      case "staff":
        await Promise.all([renderStaff(), renderTerminals()]);
        break;
      default:
        break;
    }
  } catch (error) {
    console.error("Could not refresh current view", error);
    syncStatus("รีเฟรชไม่สำเร็จ · ตรวจสอบการเชื่อมต่อ");
  } finally {
    refreshBusy = false;
    setSharedRefreshState(false, refreshToken);
  }
}
async function refreshShop() {
  if (refreshBusy || !cloud || navigator.onLine === false) return;
  const refreshToken = Symbol("shop-refresh");
  refreshBusy = true;
  setSharedRefreshState(true, refreshToken);
  try {
    await loadCloudProducts();
    await flushLearning();
  } catch {
    syncStatus("เชื่อมต่อขาดช่วง · ข้อมูลราคาอาจยังไม่ล่าสุด");
  } finally {
    refreshBusy = false;
    setSharedRefreshState(false, refreshToken);
  }
}
function downloadJson(value, name) {
  const a = document.createElement("a");
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value)], { type: "application/json" }),
  );
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function exportData() {
  if (cloudRole !== "owner")
    return toast("ให้เจ้าของร้านเข้าสู่ระบบเพื่อสำรองข้อมูลทั้งหมด");
  const button = document.getElementById("shopBackupBtn");
  button.disabled = true;
  try {
    const { data, error } = await cloud.rpc("export_shop_backup");
    if (error || data?.format !== "village-shop-backup")
      throw error || new Error("Invalid backup");
    data.attachments = [];
    for (const slip of data.tables.shop_payment_slips || []) {
      const file = await cloud.storage
        .from("shop-payment-slips")
        .download(slip.path);
      if (file.error) throw file.error;
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file.data);
      });
      data.attachments.push({ path: slip.path, data_url: dataUrl });
    }
    downloadJson(
      data,
      "shop-backup-" + new Date().toISOString().slice(0, 10) + ".json",
    );
    localStorage.setItem("shop-last-backup", new Date().toISOString());
    toast("สร้างไฟล์สำรองสินค้า บิล ยอดค้าง เครดิต และประวัติแล้ว");
  } catch {
    toast("สำรองข้อมูลไม่สำเร็จ กรุณาลองอีกครั้ง");
  } finally {
    button.disabled = false;
  }
}
window.addEventListener("online", refreshShop);
window.addEventListener("offline", () =>
  syncStatus("ออฟไลน์ · ราคาที่แสดงเป็นข้อมูลที่เก็บไว้ กรุณาเชื่อมต่อก่อนรับเงิน"),
);
window.addEventListener("storage", (event) => {
  if (event.key === "shop-pending-transaction") renderRecovery();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopCamera();
  else if (Date.now() - lastProductSync > 30000) refreshShop();
});
window.addEventListener("pagehide", stopCamera);

renderProducts();
renderAdmin();
renderCart();
renderRecovery();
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
    const { error } = await reliableRpc("receive_credit_payment", {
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
  const sale = debtRows.find((row) => String(row.id) === String(id));
  if (!sale || debtPaymentBusy) return;
  const { error } = await cloud.rpc("remove_credit_item_checked", {
    p_sale_id: id,
    p_index: index,
    p_expected_items: sale.items,
  });
  if (error) {
    toast(
      error.message?.includes("changed")
        ? "บิลถูกแก้จากอีกเครื่อง โหลดรายการใหม่แล้ว กรุณาตรวจอีกครั้ง"
        : "ลบไม่ได้ ยอดใหม่ต้องไม่น้อยกว่ายอดที่จ่ายแล้ว และต้องเหลือสินค้าในบิล",
    );
    await loadDebts();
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
  if (error?.message?.includes("slip already used"))
    return "ภาพสลิปนี้ใช้กับรายการอื่นแล้ว กรุณาตรวจการชำระ";
  if (
    error?.message?.includes("slip required") ||
    error?.message?.includes("slip upload")
  )
    return "กรุณาแนบภาพสลิปก่อนยืนยันรับเงิน";
  if (error?.message?.includes("slip photo unavailable"))
    return "อ่านภาพสลิปที่เก็บไว้ไม่ได้ ให้เจ้าของตรวจสอบรายการรอตรวจสอบ";
  if (error?.message?.includes("approved terminal"))
    return "เครื่องนี้ยังไม่ได้เชื่อมเครื่องขาย ให้เจ้าของร้านสร้างรหัสในเมนูจัดการบุคลากร แล้วใช้เมนูเชื่อมเครื่องขาย";
  if (error?.message?.includes("เก็บรายการ")) return error.message;
  if (error?.message?.includes("reference already used"))
    return "เลขอ้างอิงนี้ใช้รับชำระบิลอื่นแล้ว กรุณาตรวจรายการเงินเข้า";
  if (error?.message?.includes("pending transaction"))
    return "มีรายการรอตรวจสอบ กรุณาใช้ปุ่มตรวจสอบรายการด้านบนก่อน";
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
          (Number(row.qr_amount) > 0
            ? '<button class="soft" data-slip-event="' +
              safe(row.event_key) +
              '">ดูสลิป</button>'
            : "") +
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
    resetPaymentSlip();
    window.pendingQrPayment = { ...pending, amount };
    document.getElementById("paymentQrModal").style.display = "flex";
  } catch (error) {
    toast("สร้าง QR ไม่สำเร็จ กรุณาลองอีกครั้ง");
  }
}

async function confirmQrPayment() {
  if (!paymentSlip || slipPhotoBusy) {
    toast("แนบภาพสลิปและตรวจยอดเงินเข้าก่อนยืนยัน");
    return;
  }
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
