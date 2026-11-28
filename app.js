// PlateU app logic — onboarding, weekly plan, grocery list, fridge scan.
// Everything runs in the browser; state is kept in localStorage.

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const money = (n) => DS().currency + n.toFixed(2).replace(/\.00$/, "");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const SLOT_EMOJI = { breakfast: "🍳", lunch: "🥗", dinner: "🍽️" };
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const STORE_KEY = "plateu-v1";

function baseState() {
  return {
    prefs: { region: "in", store: null, budget: 3000, household: 2, diet: "all", allergens: [], calorie: 2000 },
    plan: null,
    prepMode: false,
    checked: [],
    custom: [],
    done: false,
  };
}

let state = (() => {
  const raw = loadState();
  if (!raw) return baseState();
  const merged = { ...baseState(), ...raw, prefs: { ...baseState().prefs, ...(raw.prefs || {}) } };
  if (!raw.prefs || !raw.prefs.region) {
    // Saves from before regions existed hold US plans — keep them on the US dataset.
    merged.prefs.region = merged.plan || DATA.us.stores.includes(merged.prefs.store) ? "us" : "in";
  }
  return merged;
})();

function loadState() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)); } catch { return null; }
}
function save() { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }

// The active region's dataset (stores, recipes, currency, budget range).
const DS = () => DATA[state.prefs.region] || DATA.in;

// A recipe's cost is what its ingredients add up to — keep the two in
// sync here so the plan total and the grocery total always agree.
for (const key of Object.keys(DATA)) {
  for (const r of DATA[key].recipes) r.cost = Math.round(r.ingredients.reduce((s, i) => s + i[3], 0) * 100) / 100;
}

const allRecipes = () => [...DS().recipes, ...state.custom.filter((c) => (c.region || "in") === state.prefs.region)];
const recipeById = (id) => allRecipes().find((r) => r.id === id);
// Recipes are written for 2 servings, so scale by household.
const scale = () => state.prefs.household / 2;

/* ---------------- Onboarding ---------------- */

let obStep = 0;

// (Re)build the region-dependent onboarding grids: stores, diets, allergens.
function renderObGrids() {
  $("#storeGrid").innerHTML = DS().stores.map((s) =>
    `<button class="chip" data-store="${esc(s)}">${esc(s)}</button>`).join("");
  $("#allergenGrid").innerHTML = DS().allergens.map((a) =>
    `<button class="chip" data-allergen="${esc(a)}">${esc(a)}</button>`).join("");
  $("#dietGrid").innerHTML = DS().diets.map((d) =>
    `<button class="chip" data-diet="${esc(d.id)}">${esc(d.label)}</button>`).join("");
  $$("#regionGrid .chip").forEach((c) => c.classList.toggle("selected", c.dataset.region === state.prefs.region));
  markObSelections();
  applyBudgetUI();
}

function markObSelections() {
  if (state.prefs.store) $$("#storeGrid .chip").forEach((c) => c.classList.toggle("selected", c.dataset.store === state.prefs.store));
  $$("#dietGrid .chip").forEach((c) => c.classList.toggle("selected", c.dataset.diet === state.prefs.diet));
  state.prefs.allergens.forEach((a) => $(`#allergenGrid [data-allergen="${a}"]`)?.classList.add("selected"));
  $("#hhOut").textContent = state.prefs.household;
  $("#calorieRange").value = state.prefs.calorie;
  $("#calorieOut").textContent = state.prefs.calorie.toLocaleString();
}

// Slider range, currency symbol and the Premium screen's prices follow the region.
function applyBudgetUI() {
  const b = DS().budget, cur = DS().currency;
  const range = $("#budgetRange");
  range.min = b.min; range.max = b.max; range.step = b.step; range.value = state.prefs.budget;
  $("#budgetSym").textContent = cur;
  $("#budgetOut").textContent = state.prefs.budget.toLocaleString("en-IN");
  $("#rangeMin").textContent = cur + b.min.toLocaleString("en-IN");
  $("#rangeMax").textContent = cur + b.max.toLocaleString("en-IN");
  $("#priceYearly").textContent = state.prefs.region === "in" ? " ₹3,999 / year" : " $49.99 / year";
  $("#priceWeekly").textContent = state.prefs.region === "in" ? " ₹999 / week" : " $14.99 / week";
}

function buildOnboarding() {
  renderObGrids();

  $("#regionGrid").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-region]"); if (!btn) return;
    if (state.prefs.region === btn.dataset.region) return;
    state.prefs.region = btn.dataset.region;
    state.prefs.store = null;
    state.prefs.diet = "all";
    state.prefs.allergens = [];
    state.prefs.budget = DS().budget.def;
    renderObGrids();
    renderFridgeGrid();
  });

  $("#storeGrid").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-store]"); if (!btn) return;
    state.prefs.store = btn.dataset.store;
    $$("#storeGrid .chip").forEach((c) => c.classList.toggle("selected", c === btn));
  });

  $("#dietGrid").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-diet]"); if (!btn) return;
    state.prefs.diet = btn.dataset.diet;
    $$("#dietGrid .chip").forEach((c) => c.classList.toggle("selected", c === btn));
  });

  $("#allergenGrid").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-allergen]"); if (!btn) return;
    const a = btn.dataset.allergen;
    state.prefs.allergens = state.prefs.allergens.includes(a)
      ? state.prefs.allergens.filter((x) => x !== a)
      : [...state.prefs.allergens, a];
    btn.classList.toggle("selected");
  });

  $("#budgetRange").addEventListener("input", (e) => {
    state.prefs.budget = +e.target.value;
    $("#budgetOut").textContent = state.prefs.budget.toLocaleString("en-IN");
  });
  $("#calorieRange").addEventListener("input", (e) => {
    state.prefs.calorie = +e.target.value;
    $("#calorieOut").textContent = state.prefs.calorie.toLocaleString();
  });
  $("#hhMinus").addEventListener("click", () => setHousehold(-1));
  $("#hhPlus").addEventListener("click", () => setHousehold(1));

  $("#obNext").addEventListener("click", nextStep);
  $("#obBack").addEventListener("click", () => showStep(obStep - 1));

  // Selections were restored by renderObGrids() above.
}

function setHousehold(d) {
  state.prefs.household = Math.min(8, Math.max(1, state.prefs.household + d));
  $("#hhOut").textContent = state.prefs.household;
}

function showStep(n) {
  obStep = Math.max(0, Math.min(3, n));
  $$(".ob-step").forEach((el) => { el.hidden = +el.dataset.step !== obStep; });
  $("#view-onboarding").scrollTop = 0;
  $("#obBar").style.width = ((obStep + 1) / 4) * 100 + "%";
  $("#obBack").hidden = obStep === 0;
  $("#obNext").textContent = obStep === 3 ? "Start free — build my plan" : "Continue";
}

function nextStep() {
  if (obStep === 0 && !state.prefs.store) { alert("Pick the store you shop at first."); return; }
  if (obStep < 3) { showStep(obStep + 1); return; }
  state.done = true;
  state.plan = generatePlan();
  state.checked = [];
  save();
  enterApp();
}

/* ---------------- Plan generation ---------------- */

function fitsPrefs(r) {
  const { diet, allergens } = state.prefs;
  if (diet === "veg" && !r.diet.includes("veg") && !r.diet.includes("vegan")) return false;
  if (diet === "vegan" && !r.diet.includes("vegan")) return false;
  // Eggetarian: vegetarian food plus eggs, but no meat or fish.
  if (diet === "egg" && (r.meat || (!r.diet.includes("veg") && !r.diet.includes("vegan") && !r.allergens.includes("egg")))) return false;
  if (diet === "gluten-free" && r.allergens.includes("gluten")) return false;
  return !r.allergens.some((a) => allergens.includes(a));
}

function poolFor(slot) {
  let pool = allRecipes().filter((r) => r.slot === slot && fitsPrefs(r));
  if (state.prefs.diet === "high-protein") pool.sort((a, b) => b.protein - a.protein);
  if (pool.length < 3) pool = allRecipes().filter((r) => r.slot === slot);
  return pool;
}

// Pick 7 meals for a slot, cycling the pool so nothing repeats back-to-back.
// In prep mode, lean on prep-friendly recipes and repeat them on purpose.
function pickWeek(slot) {
  let pool = poolFor(slot);
  if (state.prepMode) {
    const prep = pool.filter((r) => r.prep);
    if (prep.length >= 2) {
      return Array.from({ length: 7 }, (_, i) => prep[i % Math.min(3, prep.length)].id);
    }
  }
  const picks = [];
  for (let i = 0; i < 7; i++) picks.push(pool[i % pool.length].id);
  return picks;
}

function planCost(plan) {
  let total = 0;
  for (const day of plan) for (const slot of ["breakfast", "lunch", "dinner"]) {
    total += recipeById(day[slot]).cost * scale();
  }
  return total;
}

// If the first pass lands over budget, swap the priciest meals for the
// cheapest unused ones in the same slot until it fits (or we run out).
// Meals are tried priciest-first, but a meal with no cheaper swap left
// must not stop the others from being trimmed.
function trimToBudget(plan) {
  const budget = state.prefs.budget;
  let guard = 60;
  while (planCost(plan) > budget && guard-- > 0) {
    const meals = [];
    plan.forEach((day, d) => ["breakfast", "lunch", "dinner"].forEach((slot) => {
      meals.push({ d, slot, r: recipeById(day[slot]) });
    }));
    meals.sort((a, b) => b.r.cost - a.r.cost);
    let swapped = false;
    for (const m of meals) {
      const used = new Set(plan.map((day) => day[m.slot]));
      const cheaper = poolFor(m.slot)
        .filter((r) => !used.has(r.id) && r.cost < m.r.cost)
        .sort((a, b) => a.cost - b.cost)[0];
      if (cheaper) { plan[m.d][m.slot] = cheaper.id; swapped = true; break; }
    }
    if (!swapped) break;
  }
  return plan;
}

function generatePlan() {
  const b = pickWeek("breakfast"), l = pickWeek("lunch"), d = pickWeek("dinner");
  const plan = DAYS.map((_, i) => ({ breakfast: b[i], lunch: l[i], dinner: d[i] }));
  return trimToBudget(plan);
}

/* ---------------- Rendering: plan ---------------- */

function enterApp() {
  $("#view-onboarding").hidden = true;
  $("#view-main").hidden = false;
  $("#view-main").scrollTop = 0;
  const p = state.prefs;
  $("#headSummary").textContent = `${p.store} · ${DS().currency}${p.budget.toLocaleString("en-IN")}/week · ${p.household} people`;
  $("#prepToggle").checked = state.prepMode;
  renderPlan();
  renderGroceries();
}

function renderPlan() {
  const cost = planCost(state.plan);
  $("#planCost").textContent = money(cost);
  $("#planBudget").textContent = `${DS().currency}${state.prefs.budget.toLocaleString("en-IN")}`;
  const pct = Math.min(100, (cost / state.prefs.budget) * 100);
  const meter = $("#budgetMeter");
  meter.style.width = pct + "%";
  meter.classList.toggle("over", cost > state.prefs.budget);
  $("#budgetMsg").textContent = cost <= state.prefs.budget
    ? `✓ Under budget by ${money(state.prefs.budget - cost)} — no nasty surprise at the till.`
    : `Over by ${money(cost - state.prefs.budget)} — swap a few meals for cheaper ones.`;

  $("#weekPlan").innerHTML = state.plan.map((day, d) => {
    const dayKcal = ["breakfast", "lunch", "dinner"].reduce((s, slot) => s + recipeById(day[slot]).kcal, 0);
    const cards = ["breakfast", "lunch", "dinner"].map((slot) => {
      const r = recipeById(day[slot]);
      return `<div class="meal-card" data-open="${r.id}" role="button" tabindex="0">
        <div class="meal-emoji">${SLOT_EMOJI[slot]}</div>
        <div class="meal-info">
          <span class="meal-slot">${slot}</span>
          <strong>${esc(r.name)}</strong>
          <div class="meal-meta">${r.time} min · ${r.kcal} kcal · ${money(r.cost * scale())}</div>
        </div>
        <button class="swap-btn" data-swap="${d}:${slot}">Swap</button>
      </div>`;
    }).join("");
    return `<div class="day-block"><div class="day-title">${DAYS[d]}<span class="muted">${dayKcal} kcal</span></div>${cards}</div>`;
  }).join("");
}

function swapMeal(d, slot) {
  const used = new Set(state.plan.map((day) => day[slot]));
  const options = poolFor(slot).filter((r) => !used.has(r.id));
  const next = options[0] || poolFor(slot).find((r) => r.id !== state.plan[d][slot]);
  if (!next) return;
  state.plan[d][slot] = next.id;
  state.plan = trimToBudget(state.plan);
  state.checked = [];
  save();
  renderPlan();
  renderGroceries();
}

/* ---------------- Rendering: groceries ---------------- */

function groceryItems() {
  const map = new Map();
  for (const day of state.plan) for (const slot of ["breakfast", "lunch", "dinner"]) {
    const r = recipeById(day[slot]);
    for (const [name, qty, unit, price, aisle] of r.ingredients) {
      const key = name.toLowerCase();
      if (!map.has(key)) map.set(key, { name, qty: 0, unit, price: 0, aisle });
      const item = map.get(key);
      item.qty += qty * scale();
      item.price += price * scale();
    }
  }
  return [...map.values()];
}

function renderGroceries() {
  const items = groceryItems();
  const total = items.reduce((s, i) => s + i.price, 0);
  $("#groceryTotal").textContent = money(total);
  const doneCount = items.filter((i) => state.checked.includes(i.name)).length;
  $("#groceryMeter").style.width = items.length ? (doneCount / items.length) * 100 + "%" : "0%";
  $("#groceryProgress").textContent = `${doneCount} of ${items.length} items in the cart`;

  $("#groceryList").innerHTML = DS().aisles.map((aisle) => {
    const inAisle = items.filter((i) => i.aisle === aisle);
    if (!inAisle.length) return "";
    return `<div class="aisle-title">${esc(aisle)}</div>` + inAisle.map((i) => `
      <label class="grocery-item ${state.checked.includes(i.name) ? "done" : ""}">
        <input type="checkbox" data-check="${esc(i.name)}" ${state.checked.includes(i.name) ? "checked" : ""}>
        <span class="g-name">${esc(i.name)} <span class="muted small">× ${Math.round(i.qty * 10) / 10} ${esc(i.unit)}</span></span>
        <span class="g-price">${money(i.price)}</span>
      </label>`).join("");
  }).join("");
}

/* ---------------- Fridge scan ---------------- */

const fridgeHave = new Set();

function renderFridgeGrid() {
  $("#fridgeGrid").innerHTML = DS().fridge.map((s) =>
    `<button class="chip ${fridgeHave.has(s) ? "selected" : ""}" data-fridge="${esc(s)}">${esc(s)}</button>`).join("");
}

function buildFridge() {
  renderFridgeGrid();
  $("#fridgeGrid").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-fridge]"); if (!btn) return;
    const s = btn.dataset.fridge;
    fridgeHave.has(s) ? fridgeHave.delete(s) : fridgeHave.add(s);
    btn.classList.toggle("selected");
  });
  $("#fridgePhoto").addEventListener("change", (e) => {
    const file = e.target.files[0]; if (!file) return;
    const img = $("#fridgeImg");
    img.src = URL.createObjectURL(file);
    img.hidden = false;
    $("#scanLabel").textContent = "Photo added — now tap what's in it below ↓";
  });
  $("#fridgeFind").addEventListener("click", findFridgeMeals);
}

function findFridgeMeals() {
  const box = $("#fridgeResults");
  if (!fridgeHave.size) { box.innerHTML = `<p class="muted small">Tap a few ingredients first.</p>`; return; }
  const scored = allRecipes().map((r) => {
    const names = r.ingredients.map((i) => i[0].toLowerCase());
    const hits = names.filter((n) => [...fridgeHave].some((h) => n.includes(h.toLowerCase()) || h.toLowerCase().includes(n)));
    return { r, hits: hits.length, total: names.length };
  }).filter((x) => x.hits > 0).sort((a, b) => b.hits / b.total - a.hits / a.total).slice(0, 6);

  box.innerHTML = scored.length ? scored.map(({ r, hits, total }) => `
    <div class="meal-card" data-open="${r.id}" role="button" tabindex="0">
      <div class="meal-emoji">${SLOT_EMOJI[r.slot]}</div>
      <div class="meal-info">
        <strong>${esc(r.name)}</strong>
        <div class="meal-meta"><span class="match-score">${Math.round((hits / total) * 100)}% covered</span> · you have ${hits} of ${total} ingredients</div>
      </div>
    </div>`).join("")
    : `<p class="muted small">No recipe matches those yet — try adding eggs, rice or pasta, they unlock a lot.</p>`;
}

/* ---------------- Recipes tab ---------------- */

let recipeFilter = "all";

function renderRecipes() {
  const q = $("#recipeSearch").value.trim().toLowerCase();
  const list = allRecipes().filter((r) => {
    if (recipeFilter === "veg" && !r.diet.includes("veg") && !r.diet.includes("vegan")) return false;
    if (recipeFilter === "prep" && !r.prep) return false;
    if (["breakfast", "lunch", "dinner"].includes(recipeFilter) && r.slot !== recipeFilter) return false;
    return r.name.toLowerCase().includes(q);
  });
  $("#recipeList").innerHTML = list.length ? list.map((r) => `
    <div class="meal-card" data-open="${r.id}" role="button" tabindex="0">
      <div class="meal-emoji">${SLOT_EMOJI[r.slot]}</div>
      <div class="meal-info">
        <span class="meal-slot">${r.slot}${r.prep ? " · prep-friendly" : ""}</span>
        <strong>${esc(r.name)}</strong>
        <div class="meal-meta">${r.time} min · ${r.kcal} kcal · ${r.protein}g protein · ${money(r.cost)} / batch</div>
      </div>
    </div>`).join("") : `<p class="muted small">Nothing matches that search.</p>`;
}

function importRecipe() {
  const name = $("#impName").value.trim();
  const lines = $("#impIngs").value.split("\n").map((l) => l.trim()).filter(Boolean);
  if (!name || !lines.length) { $("#impMsg").textContent = "Give it a name and at least one ingredient."; return; }
  const ingredients = lines.map((l) => {
    const [n, q, u, p] = l.split(",").map((x) => (x || "").trim());
    return [n || "Ingredient", parseFloat(q) || 1, u || "pc", parseFloat(p) || 0.5, "Pantry"];
  });
  const cost = ingredients.reduce((s, i) => s + i[3], 0);
  state.custom.push({
    id: "custom-" + Date.now(), region: state.prefs.region, name, slot: "dinner", time: 25, kcal: 450, protein: 15,
    diet: [], allergens: [], prep: false, cost: Math.round(cost * 100) / 100,
    blurb: "Imported by you.", ingredients,
    steps: ["Prep the ingredients as listed.", "Cook everything together until done.", "Taste, season and serve."],
  });
  save();
  $("#impName").value = ""; $("#impIngs").value = "";
  $("#impMsg").textContent = `Added “${name}” to your library.`;
  renderRecipes();
}

/* ---------------- Recipe dialog ---------------- */

function openRecipe(id) {
  const r = recipeById(id); if (!r) return;
  const tags = [...r.diet, ...(r.prep ? ["meal prep"] : []), ...r.allergens.map((a) => "contains " + a)];
  $("#dialogBody").innerHTML = `
    <h3>${esc(r.name)}</h3>
    <p class="muted">${esc(r.blurb)}</p>
    <div class="tag-row">${tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div>
    <p class="small"><strong>${r.time} min</strong> · ${r.kcal} kcal · ${r.protein}g protein · ${money(r.cost * scale())} for ${state.prefs.household} people</p>
    <h4>Ingredients</h4>
    <ul>${r.ingredients.map(([n, q, u]) => `<li>${esc(n)} — ${Math.round(q * scale() * 10) / 10} ${esc(u)}</li>`).join("")}</ul>
    <h4>Method</h4>
    <ol>${r.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>`;
  $("#recipeDialog").showModal();
}

/* ---------------- Wiring ---------------- */

document.addEventListener("click", (e) => {
  const swap = e.target.closest("[data-swap]");
  if (swap) { e.stopPropagation(); const [d, slot] = swap.dataset.swap.split(":"); swapMeal(+d, slot); return; }
  const open = e.target.closest("[data-open]");
  if (open) openRecipe(open.dataset.open);
});

$$(".tabbar button").forEach((btn) => btn.addEventListener("click", () => {
  $$(".tabbar button").forEach((b) => b.classList.toggle("active", b === btn));
  $$(".panel").forEach((p) => { p.hidden = p.id !== "panel-" + btn.dataset.tab; });
  $(".tab-panels").scrollTop = 0;
}));

$("#groceryList").addEventListener("change", (e) => {
  const box = e.target.closest("[data-check]"); if (!box) return;
  const name = box.dataset.check;
  state.checked = box.checked ? [...state.checked, name] : state.checked.filter((n) => n !== name);
  save();
  renderGroceries();
});

$("#prepToggle").addEventListener("change", (e) => {
  state.prepMode = e.target.checked;
  state.plan = generatePlan();
  state.checked = [];
  save();
  renderPlan();
  renderGroceries();
});

$("#recipeSearch").addEventListener("input", renderRecipes);
$("#recipeFilters").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-filter]"); if (!btn) return;
  recipeFilter = btn.dataset.filter;
  $$("#recipeFilters .chip").forEach((c) => c.classList.toggle("active", c === btn));
  renderRecipes();
});
$("#impBtn").addEventListener("click", importRecipe);
$("#dialogClose").addEventListener("click", () => $("#recipeDialog").close());
// Two-tap reset: first tap arms the button, second tap within 3 seconds
// clears everything. (An in-app confirm, so it works the same everywhere.)
let resetArmed = false;
$("#resetBtn").addEventListener("click", () => {
  const btn = $("#resetBtn");
  if (!resetArmed) {
    resetArmed = true;
    btn.textContent = "↺ Sure?";
    btn.classList.add("armed");
    setTimeout(() => { resetArmed = false; btn.textContent = "↺"; btn.classList.remove("armed"); }, 3000);
    return;
  }
  localStorage.removeItem(STORE_KEY);
  location.reload();
});

buildOnboarding();
buildFridge();
renderRecipes();
if (state.done && state.plan) enterApp(); else showStep(0);
