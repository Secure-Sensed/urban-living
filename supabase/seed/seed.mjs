// Seeds a local Supabase instance with demo data: reference commodities,
// SEC-accredited warehouses, territories/agents, merchant/financier orgs,
// funded liquidity pools, ~60 historical deposits (for later forecast
// signal), and one demo login per role. Run after `supabase start`, with
// SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY set (see .env.example) --
// requires the service role key because it creates auth users directly.
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error(
    "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (copy .env.example to .env, " +
      "then fill in the values `supabase start` prints).",
  );
  process.exit(1);
}

const DEMO_PASSWORD = "UrbanLiving!2026";

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
function randomFrom(arr) {
  return arr[randomInt(0, arr.length - 1)];
}
function randomDateWithinMonths(monthsBack) {
  const now = Date.now();
  const past = now - monthsBack * 30 * 24 * 60 * 60 * 1000;
  return new Date(randomInt(past, now)).toISOString().slice(0, 10);
}
function insertOrThrow(table) {
  return async (rows) => {
    const { data, error } = await supabase.from(table).insert(rows).select();
    if (error) throw new Error(`insert into ${table} failed: ${error.message}`);
    return data;
  };
}

async function createAuthUser({ email, password, role, full_name, phone, state, lga, cooperative_name }) {
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { role, full_name, phone, state, lga, cooperative_name },
  });
  if (error) throw new Error(`createUser(${email}) failed: ${error.message}`);
  return data.user.id; // handle_new_user() trigger creates the matching profiles row
}

async function updateProfile(id, fields) {
  const { error } = await supabase.from("profiles").update(fields).eq("id", id);
  if (error) throw new Error(`update profiles(${id}) failed: ${error.message}`);
}

async function main() {
  console.log("Seeding commodities...");
  const commodities = await insertOrThrow("commodities")([
    { name: "Maize", unit: "kg", max_moisture_pct: 13.5, reference_price_ngn_per_kg: 450, grade_bands: gradeBands() },
    { name: "Sorghum", unit: "kg", max_moisture_pct: 13.0, reference_price_ngn_per_kg: 400, grade_bands: gradeBands() },
    { name: "Soybean", unit: "kg", max_moisture_pct: 12.0, reference_price_ngn_per_kg: 750, grade_bands: gradeBands() },
    { name: "Paddy Rice", unit: "kg", max_moisture_pct: 14.0, reference_price_ngn_per_kg: 550, grade_bands: gradeBands() },
    { name: "Sesame", unit: "kg", max_moisture_pct: 8.0, reference_price_ngn_per_kg: 1200, grade_bands: gradeBands() },
    { name: "Cocoa", unit: "kg", max_moisture_pct: 7.5, reference_price_ngn_per_kg: 2800, grade_bands: gradeBands() },
    { name: "Cashew", unit: "kg", max_moisture_pct: 10.0, reference_price_ngn_per_kg: 1100, grade_bands: gradeBands() },
    { name: "Ginger", unit: "kg", max_moisture_pct: 12.0, reference_price_ngn_per_kg: 1500, grade_bands: gradeBands() },
  ]);
  const cId = Object.fromEntries(commodities.map((c) => [c.name, c.id]));

  console.log("Seeding territories...");
  const territories = await insertOrThrow("territories")([
    { name: "North Central", states: ["Benue", "Niger", "Kogi", "Nasarawa", "Kwara"], lgas: [] },
    { name: "North West", states: ["Kaduna", "Kano", "Kebbi", "Sokoto", "Zamfara"], lgas: [] },
    { name: "South West / South South", states: ["Ogun", "Oyo", "Ondo", "Cross River"], lgas: [] },
  ]);

  console.log("Seeding warehouses...");
  const warehouseDefs = [
    ["Benue Central Warehouse", "Makurdi", "Benue", 7.7333, 8.5333, ["Soybean", "Maize", "Sorghum"]],
    ["Kaduna Grain Hub", "Kaduna", "Kaduna", 10.5222, 7.4383, ["Maize", "Sorghum", "Ginger"]],
    ["Zaria Produce Store", "Zaria", "Kaduna", 11.0667, 7.7000, ["Ginger", "Maize"]],
    ["Kano Commodity Warehouse", "Kano", "Kano", 12.0000, 8.5167, ["Maize", "Sesame", "Sorghum"]],
    ["Dawakin Kudu Warehouse", "Dawakin Kudu", "Kano", 11.9833, 8.8333, ["Sesame", "Maize"]],
    ["Minna Grains Depot", "Minna", "Niger", 9.6139, 6.5569, ["Maize", "Paddy Rice", "Soybean"]],
    ["Bida Rice Mill Warehouse", "Bida", "Niger", 9.0833, 6.0167, ["Paddy Rice"]],
    ["Kebbi Rice Terminal", "Birnin Kebbi", "Kebbi", 12.4500, 4.2000, ["Paddy Rice", "Sesame"]],
    ["Jalingo Produce Warehouse", "Jalingo", "Taraba", 8.8833, 11.3667, ["Maize", "Soybean", "Sesame"]],
    ["Yola Commodity Store", "Yola", "Adamawa", 9.2000, 12.4833, ["Sesame", "Maize"]],
    ["Gombe Grains Warehouse", "Gombe", "Gombe", 10.2833, 11.1667, ["Sorghum", "Sesame"]],
    ["Abeokuta Agro Warehouse", "Abeokuta", "Ogun", 7.1500, 3.3500, ["Cashew", "Maize"]],
    ["Ibadan Commodity Exchange Store", "Ibadan", "Oyo", 7.3775, 3.9470, ["Cocoa", "Cashew", "Maize"]],
    ["Akure Cocoa House", "Akure", "Ondo", 7.2500, 5.2000, ["Cocoa"]],
    ["Calabar Export Warehouse", "Calabar", "Cross River", 4.9500, 8.3250, ["Cocoa", "Cashew"]],
  ];
  const warehouses = await insertOrThrow("warehouses")(
    warehouseDefs.map(([name, lga, state, lat, lng, commodityNames], i) => ({
      name,
      operator_name: `${name} Operations`,
      sec_accreditation_id: `NCX-WH-${String(i + 1).padStart(4, "0")}`,
      accreditation_expiry: "2027-06-30",
      state,
      lga,
      lat,
      lng,
      capacity_mt: randomInt(800, 6000),
      used_capacity_mt: randomInt(100, 1500),
      commodities: commodityNames.map((n) => cId[n]),
      status: "active",
    })),
  );
  const wByState = {};
  for (const w of warehouses) (wByState[w.state] ??= []).push(w);

  console.log("Seeding organisations...");
  const organisations = await insertOrThrow("organisations")([
    { name: "AgroProcess Foods Ltd", type: "merchant", rc_number: "RC1234567", contact: "ops@agroprocess.ng", status: "active" },
    { name: "Sahel Grains Trading Co", type: "merchant", rc_number: "RC7654321", contact: "trade@sahelgrains.ng", status: "active" },
    { name: "Fidelity Agri Finance", type: "financier", rc_number: "RC1122334", contact: "desk@fidelityagri.ng", status: "active" },
    { name: "NIRSAL Microfinance Partners", type: "financier", rc_number: "RC4433221", contact: "partners@nirsalmfp.ng", status: "active" },
  ]);
  const orgId = Object.fromEntries(organisations.map((o) => [o.name, o.id]));

  console.log("Seeding liquidity pools...");
  await insertOrThrow("liquidity_pools")([
    {
      name: "Fidelity e-WR Advance Pool",
      funder_organisation_id: orgId["Fidelity Agri Finance"],
      total_ngn: 50000000,
      available_ngn: 50000000,
      product_types: ["ewr_advance"],
      advance_rate: 0.7,
      commodities: [],
      status: "active",
    },
    {
      name: "NIRSAL Factoring Pool",
      funder_organisation_id: orgId["NIRSAL Microfinance Partners"],
      total_ngn: 80000000,
      available_ngn: 80000000,
      product_types: ["invoice_factoring"],
      advance_rate: null,
      commodities: [],
      status: "active",
    },
  ]);

  console.log("Creating demo + filler auth users...");
  const demoOperatorWarehouse = warehouses[0]; // Benue Central Warehouse

  const adminId = await createAuthUser({
    email: "admin@urbanlt.com",
    password: DEMO_PASSWORD,
    role: "admin",
    full_name: "Admin Demo",
  });

  const agentDemoId = await createAuthUser({
    email: "agent@urbanlt.com",
    password: DEMO_PASSWORD,
    role: "agent",
    full_name: "Agent Demo",
    state: "Benue",
    lga: "Makurdi",
  });
  const agent2Id = await createAuthUser({
    email: "agent2.seed@urbanlt.com",
    password: DEMO_PASSWORD,
    role: "agent",
    full_name: "Aisha Bello",
    state: "Kaduna",
    lga: "Kaduna",
  });
  const agent3Id = await createAuthUser({
    email: "agent3.seed@urbanlt.com",
    password: DEMO_PASSWORD,
    role: "agent",
    full_name: "Tunde Afolabi",
    state: "Oyo",
    lga: "Ibadan",
  });

  const operatorDemoId = await createAuthUser({
    email: "operator@urbanlt.com",
    password: DEMO_PASSWORD,
    role: "operator",
    full_name: "Operator Demo",
  });

  const merchantDemoId = await createAuthUser({
    email: "merchant@urbanlt.com",
    password: DEMO_PASSWORD,
    role: "merchant",
    full_name: "Merchant Demo",
  });

  const financierDemoId = await createAuthUser({
    email: "financier@urbanlt.com",
    password: DEMO_PASSWORD,
    role: "financier",
    full_name: "Financier Demo",
  });

  const farmerDemoId = await createAuthUser({
    email: "farmer@urbanlt.com",
    password: DEMO_PASSWORD,
    role: "farmer",
    full_name: "Farmer Demo",
    state: "Benue",
    lga: "Makurdi",
    cooperative_name: "Makurdi Farmers Cooperative",
  });

  const fillerFarmerNames = [
    "Chidi Okafor", "Amina Yusuf", "Bala Musa", "Grace Eze", "Ibrahim Sani",
    "Ngozi Adeyemi", "Sadiq Aliyu", "Blessing Nwosu", "Umar Garba", "Funke Ogunleye",
    "Yakubu Danladi", "Chioma Nnamdi", "Aliyu Suleiman", "Patience Okoro", "Musa Abdullahi",
    "Ada Chukwu", "Hassan Bello", "Ijeoma Obi", "Suleiman Yakubu",
  ];
  const fillerFarmerIds = [];
  for (const name of fillerFarmerNames) {
    const state = randomFrom(["Benue", "Kaduna", "Kano", "Niger", "Oyo", "Ondo", "Ogun", "Taraba"]);
    const id = await createAuthUser({
      email: `${name.toLowerCase().replace(/\s+/g, ".")}.seed@urbanlt.com`,
      password: DEMO_PASSWORD,
      role: "farmer",
      full_name: name,
      state,
      lga: state,
    });
    fillerFarmerIds.push(id);
  }

  console.log("Wiring up agents, operator, org, warehouse assignments...");
  const agentsRows = await insertOrThrow("agents")([
    { profile_id: agentDemoId, territory_id: territories[0].id, commission_rate: 2.5, farmers_onboarded: 7, status: "active" },
    { profile_id: agent2Id, territory_id: territories[1].id, commission_rate: 2.5, farmers_onboarded: 6, status: "active" },
    { profile_id: agent3Id, territory_id: territories[2].id, commission_rate: 2.5, farmers_onboarded: 6, status: "active" },
  ]);
  const [agentDemoAgentId, agent2AgentId, agent3AgentId] = agentsRows.map((a) => a.id);

  await updateProfile(operatorDemoId, { assigned_warehouse_id: demoOperatorWarehouse.id, kyc_status: "verified" });
  await updateProfile(merchantDemoId, { organisation_id: orgId["AgroProcess Foods Ltd"], kyc_status: "verified" });
  await updateProfile(financierDemoId, { organisation_id: orgId["Fidelity Agri Finance"], kyc_status: "verified" });
  await updateProfile(farmerDemoId, { agent_id: agentDemoAgentId, kyc_status: "verified" });

  const agentIdByProfile = { [agentDemoId]: agentDemoAgentId, [agent2Id]: agent2AgentId, [agent3Id]: agent3AgentId };
  const territoryAgents = [agentDemoAgentId, agent2AgentId, agent3AgentId];
  for (const farmerId of fillerFarmerIds) {
    await updateProfile(farmerId, {
      agent_id: randomFrom(territoryAgents),
      kyc_status: randomFrom(["verified", "verified", "pending"]),
      cooperative_name: randomFrom(["Riverside Growers", "Unity Farmers Group", "Greenbelt Cooperative", null]),
    });
  }

  console.log("Seeding ~60 historical deposits...");
  const allFarmerIds = [farmerDemoId, ...fillerFarmerIds];
  const statusPool = [
    ...Array(20).fill("submitted"),
    ...Array(15).fill("matched"),
    ...Array(10).fill("in_transit"),
    ...Array(10).fill("arrived"),
    ...Array(10).fill("graded"),
    ...Array(5).fill("signed"),
    ...Array(20).fill("receipt_issued"),
    ...Array(5).fill("disbursed"),
    ...Array(5).fill("rejected"),
  ];
  const commodityNames = Object.keys(cId);

  const depositRows = [];
  for (const farmerId of allFarmerIds) {
    const count = randomInt(2, 4);
    for (let i = 0; i < count; i++) {
      const commodityName = randomFrom(commodityNames);
      const candidateWarehouses = warehouses.filter((w) => w.commodities.includes(cId[commodityName]));
      const warehouse = candidateWarehouses.length ? randomFrom(candidateWarehouses) : randomFrom(warehouses);
      depositRows.push({
        farmer_id: farmerId,
        agent_id: null, // set below once we know each farmer's agent
        commodity_id: cId[commodityName],
        estimated_qty: randomInt(500, 8000),
        unit: "kg",
        harvest_date: randomDateWithinMonths(6),
        matched_warehouse_id: warehouse.id,
        status: randomFrom(statusPool),
      });
    }
  }
  // Attach the capturing agent's profile id where the farmer has one (mirrors real intent capture on a farmer's behalf).
  const { data: farmerProfiles } = await supabase
    .from("profiles")
    .select("id, agent_id, agents:agent_id(profile_id)")
    .in("id", allFarmerIds);
  const farmerAgentProfileId = Object.fromEntries(
    (farmerProfiles ?? []).map((p) => [p.id, p.agents?.profile_id ?? null]),
  );
  for (const row of depositRows) {
    if (Math.random() < 0.6) row.agent_id = farmerAgentProfileId[row.farmer_id] ?? null;
  }

  const deposits = await insertOrThrow("deposits")(depositRows);
  console.log(`  inserted ${deposits.length} deposits`);

  console.log("Seeding intake records + e-WRs for the fully-processed subset...");
  const demoWarehouseDeposits = deposits.filter(
    (d) => d.matched_warehouse_id === demoOperatorWarehouse.id && ["graded", "signed", "receipt_issued", "disbursed"].includes(d.status),
  );
  let receiptSeq = 1;
  for (const deposit of demoWarehouseDeposits) {
    const [intake] = await insertOrThrow("intake_records")([
      {
        deposit_id: deposit.id,
        operator_id: operatorDemoId,
        actual_weight_kg: deposit.estimated_qty * (0.9 + Math.random() * 0.15),
        moisture_pct: Number((8 + Math.random() * 5).toFixed(2)),
        grade: randomFrom(["A", "B", "C"]),
        notes: "Seeded historical intake -- unsigned (signing ships in Phase 3).",
        inspected_at: new Date().toISOString(),
      },
    ]);

    if (["signed", "receipt_issued", "disbursed"].includes(deposit.status)) {
      await insertOrThrow("warehouse_receipts")([
        {
          receipt_number: `EWR-2026-${String(receiptSeq++).padStart(4, "0")}`,
          deposit_id: deposit.id,
          farmer_id: deposit.farmer_id,
          warehouse_id: demoOperatorWarehouse.id,
          commodity_id: deposit.commodity_id,
          net_weight_kg: intake.actual_weight_kg,
          grade: intake.grade,
          moisture_pct: intake.moisture_pct,
          issued_at: new Date().toISOString(),
          issued_by: operatorDemoId,
          status: deposit.status === "disbursed" ? "active" : "active",
        },
      ]);
    }
  }

  console.log("\nSeed complete. Demo logins (password for all: " + DEMO_PASSWORD + "):");
  for (const role of ["admin", "agent", "operator", "merchant", "financier", "farmer"]) {
    console.log(`  ${role.padEnd(10)} ${role}@urbanlt.com`);
  }
}

function gradeBands() {
  return [
    { grade: "A", min_score: 90 },
    { grade: "B", min_score: 75 },
    { grade: "C", min_score: 60 },
  ];
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
