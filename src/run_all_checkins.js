require("dotenv").config();

const path = require("path");
const { spawnSync } = require("child_process");

const tasks = [
  {
    enabled: process.env.RUN_100XLABS !== "false",
    label: "100XLabs",
    script: path.join(__dirname, "sub2api_100xlabs_checkin.js")
  },
  {
    enabled: process.env.RUN_ZEROAPI !== "false",
    label: "ZeroAPI",
    script: path.join(__dirname, "zeroapi_saviour_checkin.js")
  }
];

let failed = false;

for (const task of tasks) {
  if (!task.enabled) {
    console.log(`[run_all_checkins] skip ${task.label}`);
    continue;
  }

  console.log(`[run_all_checkins] start ${task.label}`);
  const result = spawnSync(process.execPath, [task.script], {
    cwd: process.cwd(),
    env: process.env,
    stdio: "inherit"
  });

  if (result.status !== 0) {
    failed = true;
    console.log(`[run_all_checkins] ${task.label} failed with code ${result.status}`);
  } else {
    console.log(`[run_all_checkins] ${task.label} finished`);
  }
}

if (failed) {
  process.exit(1);
}
