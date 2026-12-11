// seedSkills.js
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env"), quiet: true });

const mongoose = require("mongoose");
const connectDB = require("../config/db");
const Skill = require("../models/Skill");

// helper
async function upsert(name, synonyms = [], category = "", negativeGuards = []) {
  name = name.toLowerCase();
  synonyms = (synonyms || []).map(s => s.toLowerCase());
  await Skill.updateOne(
    { name },
    { $setOnInsert: { name, synonyms, category, negativeGuards } },
    { upsert: true }
  );
}

(async () => {
  await connectDB();

  // ---- Software/IT ----
  await upsert("javascript", ["js"], "Software");
  await upsert("java", [], "Software", ["script"]);
  await upsert("c", [], "Software", ["\\+\\+"]);
  await upsert("c++", ["cpp"], "Software");
  await upsert("react", [], "Software");
  await upsert("node.js", ["nodejs", "node js"], "Software");
  await upsert("c#", ["c sharp"], "Software");
  await upsert(".net", ["dotnet", "dot net"], "Software");
  await upsert("typescript", [], "Software");
  await upsert("kubernetes", ["k8s"], "Software");
  await upsert("fastapi", ["fast api"], "Software");
  await upsert("nlp", ["natural language processing"], "Data");
  await upsert("scikit-learn", ["sklearn"], "Data");
  await upsert("express", [], "Software");
  await upsert("mongodb", ["mongo db", "mongo"], "Software");
  await upsert("sql", ["mysql", "postgresql"], "Software");
  await upsert("python", [], "Software");
  await upsert("kotlin", [], "Software");
  await upsert("aws", ["amazon web services"], "Software");
  await upsert("docker", [], "Software");
  await upsert("git", [], "Software");
  await upsert("rest api", ["api development"], "Software");
  await upsert("data structures", ["ds", "dsa"], "Software");
  await upsert("algorithms", [], "Software");

  // ---- Data/AI ----
  await upsert("machine learning", ["ml"], "Data");
  await upsert("deep learning", [], "Data");
  await upsert("pandas", [], "Data");
  await upsert("numpy", [], "Data");
  await upsert("power bi", ["powerbi"], "Data");
  await upsert("tableau", [], "Data");

  // ---- Marketing ----
  await upsert("seo", ["search engine optimization"], "Marketing");
  await upsert("sem", ["search engine marketing"], "Marketing");
  await upsert("content marketing", [], "Marketing");
  await upsert("social media marketing", ["smm"], "Marketing");
  await upsert("email marketing", [], "Marketing");
  await upsert("google analytics", ["ga4"], "Marketing");
  await upsert("facebook ads", ["meta ads"], "Marketing");

  // ---- Finance ----
  await upsert("financial modeling", ["three statement model"], "Finance");
  await upsert("valuation", ["dcf", "comps"], "Finance");
  await upsert("excel", ["microsoft excel"], "Finance");
  await upsert("tally", [], "Finance");
  await upsert("quickbooks", [], "Finance");
  await upsert("budgeting", [], "Finance");

  // ---- HR ----
  await upsert("talent acquisition", ["technical recruiting"], "HR");
  await upsert("ats", ["applicant tracking system"], "HR");

  // ---- Design ----
  await upsert("ui design", ["ui"], "Design");
  await upsert("ux research", ["ux"], "Design");
  await upsert("figma", [], "Design");
  await upsert("adobe photoshop", ["photoshop"], "Design");
  await upsert("illustrator", ["adobe illustrator"], "Design");

  console.log("✅ Refined skills seeded");
})().catch(() => {
  console.error("Skill seeding failed. Check database settings.");
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
