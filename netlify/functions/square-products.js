// CHIC product registry. Existing numeric IDs must not change.
const PRODUCT_NAMES = [
  "Polka-Dot Character",
  "Pink Character",
  "Iced Coffee Character",
  "Pink Bow Girl",
  "Pink & Brown Polka Dot",
  "Pink Zebra",
  "Silver Glitter Stars",
  "Neutral Polka Dots",
  "Pink Lace",
  "Chic Girl",
  "Neutral Zebra",
  "Pink Croissant",
  "C’est La Vie",
  "Silver Glitter Zebra",
  "Glitter Angel Wings",
  "Vanilla Fawn",
  "Midnight Martini",
  "Gems",
  "Cocoa Stripes",
  "Pink Safari",
  "That's Hot!",
  "Pink Luxe",
  "Pink Stardust",
  "Mocha Leopard",
  "Polka Dot Star",
  "CHIC Primer",
  "CHIC Super Bonder",
  "Strawberries & Cream",
  "Who's Victoria?",
  "Blush Bunny",
  "Cotton Candy Stripes",
  "Midnight Blush",
  "Pink Lemonade",
  "Lace Affair",
  "Bora Bora",
  "Espresso Zebra",
  "Spa Angel",
  "White Tiger",
  "Tortoise"
];

const RETIRED = new Set([
  "Iced Coffee Character", "Pink Bow Girl",
  "Chic Girl", "Pink Croissant", "C’est La Vie"
]);
const PRICE_CENTS = 1300;
const priceCents = id => id === 25 || id === 26 ? 2000 : PRICE_CENTS;
const SQUARE_VERSION = "2026-09-16";

const normalize = value => String(value || "")
  .normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/[’‘]/g, "'")
  .replace(/[^a-z0-9]+/gi, " ")
  .trim()
  .toLowerCase();

async function square(path, options = {}) {
  const token = process.env.SQUARE_ACCESS_TOKEN;
  if (!token || !process.env.SQUARE_LOCATION_ID) throw new Error("Square is not configured");
  const response = await fetch("https://connect.squareup.com" + path, {
    ...options,
    headers: {
      Authorization: "Bearer " + token,
      "Square-Version": SQUARE_VERSION,
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });
  const data = await response.json();
  if (!response.ok) {
    console.error("Square API error", response.status, JSON.stringify(data.errors || []));
    throw new Error("Square inventory is temporarily unavailable");
  }
  return data;
}

async function getProducts() {
  const location = process.env.SQUARE_LOCATION_ID;
  const all = [];
  let cursor;
  do {
    const path = "/v2/catalog/list?types=ITEM" +
      (cursor ? "&cursor=" + encodeURIComponent(cursor) : "");
    const response = await square(path);
    all.push(...(response.objects || []));
    cursor = response.cursor;
  } while (cursor);

  const candidates = [];
  for (const obj of all) {
    if (obj.is_deleted || obj.type !== "ITEM") continue;
    const item = obj.item_data || {};
    const variations = item.variations || [];
    for (const variation of variations) {
      const v = variation.item_variation_data || {};
      const override = (v.location_overrides || []).find(o => o.location_id === location);
      const tracked = override?.track_inventory ?? v.track_inventory;
      if (variation.is_deleted || tracked !== true) continue;
      if (variation.present_at_all_locations === false &&
        !(variation.present_at_location_ids || []).includes(location)) continue;
      if ((variation.absent_at_location_ids || []).includes(location)) continue;
      candidates.push({id: variation.id, name: item.name, variation: v.name});
    }
  }

  return PRODUCT_NAMES.map(name => {
    if (RETIRED.has(name)) return { name, id: null };
    const target = normalize(name);
    const aliases = {
      "neutral zebra": ["nuetral zebra"],
      "strawberries cream": ["strawberries cream polka dot", "strawberry cream polka dot", "strawberries cream polka dots", "strawberry cream polka dots", "strawberries and cream polka dot", "strawberries and cream polka dots"],
      "pink stardust": ["stardust"],
      "chic primer": ["primer", "lash primer", "chic lash primer", "the prep edit", "primer the prep edit", "chic primer the prep edit"],
      "chic super bonder": ["bonder", "super bonder", "lash bonder", "chic bonder", "chic lash bonder", "lash super bonder", "chic lash super bonder", "the retention edit", "super bonder the retention edit", "chic super bonder the retention edit"]
    };
    const accepted = new Set([target, ...(aliases[target] || [])]);
    const matches = candidates.filter(candidate => {
      const n = normalize(candidate.name);
      return accepted.has(n) ||
        [...accepted].some(a => n === "chic lash tile " + a || n === "chic " + a);
    });
    return { name, id: matches.length === 1 ? matches[0].id : null };
  });
}

async function inventory() {
  const catalog = await getProducts();
  const ids = catalog.map(x => x.id).filter(Boolean);
  const counts = new Map();
  if (ids.length) {
    let cursor;
    do {
      const result = await square("/v2/inventory/counts/batch-retrieve", {
        method: "POST",
        body: JSON.stringify({
          catalog_object_ids: ids,
          location_ids: [process.env.SQUARE_LOCATION_ID],
          states: ["IN_STOCK"],
          ...(cursor ? { cursor } : {})
        })
      });
      for (const count of result.counts || []) {
        if (count.state === "IN_STOCK" && count.location_id === process.env.SQUARE_LOCATION_ID) {
          counts.set(count.catalog_object_id, (counts.get(count.catalog_object_id) || 0) + Number(count.quantity || 0));
        }
      }
      cursor = result.cursor;
    } while (cursor);
  }
  return catalog.map((item, id) => ({
    id, name: item.name, variationId: item.id,
    priceCents: priceCents(id),
    stock: item.id ? Math.max(0, Math.floor(counts.get(item.id) || 0)) : 0,
    linked: Boolean(item.id)
  }));
}
module.exports = { PRODUCT_NAMES, RETIRED, PRICE_CENTS, priceCents, SQUARE_VERSION, square, inventory };
