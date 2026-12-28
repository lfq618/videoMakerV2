import { spawnSync } from "node:child_process";
import path from "node:path";

/**
 * videoMakerV2 每日一键扒拍编谱 + 双平台出片 CLI
 *
 * 用法示例：
 *   npm run daily -- public/bgm.mp3 --exercise ankle --slug demo
 *   npm run daily -- public/bgm.mp3 --exercise neck --slug demo --render
 *   npm run daily -- public/bgm.mp3 --exercise kegel --slug demo --render
 */

const rawArgs = process.argv.slice(2);
if (rawArgs.length === 0 || rawArgs.includes("--help") || rawArgs.includes("-h")) {
  console.log(
    [
      "用法: npm run daily -- <audioPath> [选项]",
      "选项:",
      "  --exercise <id>       ankle | neck | kegel (默认 ankle)",
      "  --slug <name>         曲目目录标识（默认从文件名生成）",
      "  --title-zh <title>    抖音中文版主标题",
      "  --title-en <title>    YouTube Shorts 英文版主标题",
      "  --duration <sec>      正片时长（秒，默认 50）",
      "  --start <sec>         手动指定高潮起点（默认 -1 自动检测）",
      "  --offset <ms>         初始 beatOffsetMs 微调（毫秒）",
      "  --character-mode <m>  3d-rigged | 2.5d-puppet (默认 3d-rigged)",
      "  --render              分析完成后立即渲染抖音与 Shorts 双版本 MP4",
    ].join("\n"),
  );
  process.exit(0);
}

const shouldRender = rawArgs.includes("--render");
const pyArgs = rawArgs.filter((arg) => arg !== "--render");

const audioArg = pyArgs[0];
const exIdx = pyArgs.indexOf("--exercise");
const exercise = exIdx >= 0 && pyArgs[exIdx + 1] ? pyArgs[exIdx + 1] : "ankle";
if (!["ankle", "neck", "kegel"].includes(exercise)) {
  console.error(`[ERROR] 不支持的运动类型: ${exercise} (可选: ankle, neck, kegel)`);
  process.exit(1);
}

const slugIdx = pyArgs.indexOf("--slug");
const rawSlug =
  slugIdx >= 0 && pyArgs[slugIdx + 1]
    ? pyArgs[slugIdx + 1]
    : path.basename(audioArg, path.extname(audioArg));
const slug =
  rawSlug
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "daily-song";

const COMP_IDS = {
  ankle: { douyin: "AnkleDouyin", shorts: "AnkleShorts" },
  neck: { douyin: "NeckDouyin", shorts: "NeckShorts" },
  kegel: { douyin: "KegelDouyin", shorts: "KegelShorts" },
}[exercise];

const quoteWinArg = (arg) => {
  if (!/[\s"&|<>^()]/.test(arg)) return arg;
  return `"${arg.replace(/"/g, '\\"')}"`;
};

const runDirect = (cmd, args) => {
  const res = spawnSync(cmd, args, { stdio: "inherit", shell: false });
  if (res.error) {
    console.error(`[ERROR] 启动 ${cmd} 失败: ${res.error.message}`);
    process.exit(1);
  }
  if (res.status !== 0) process.exit(res.status ?? 1);
};

const runShell = (cmd, args) => {
  const useShell = process.platform === "win32";
  const finalArgs = useShell ? args.map(quoteWinArg) : args;
  const res = spawnSync(cmd, finalArgs, { stdio: "inherit", shell: useShell });
  if (res.error) {
    console.error(`[ERROR] 启动 ${cmd} 失败: ${res.error.message}`);
    process.exit(1);
  }
  if (res.status !== 0) process.exit(res.status ?? 1);
};

console.log(`\n=== [Step 1] 自动分析音频并生成 ${exercise} 专属谱面与 SFX (${slug}) ===`);
runDirect("python", ["scripts/auto_beatmap.py", ...pyArgs]);

const dyProps = `out/charts/${slug}/${exercise}/props-douyin.json`;
const shProps = `out/charts/${slug}/${exercise}/props-shorts.json`;
const dyOut = `out/${slug}-${exercise}-douyin.mp4`;
const shOut = `out/${slug}-${exercise}-shorts.mp4`;

if (shouldRender) {
  console.log(`\n=== [Step 2] 渲染 ${COMP_IDS.douyin} -> ${dyOut} ===`);
  runShell("npx", ["remotion", "render", COMP_IDS.douyin, dyOut, `--props=${dyProps}`]);

  console.log(`\n=== [Step 3] 渲染 ${COMP_IDS.shorts} -> ${shOut} ===`);
  runShell("npx", ["remotion", "render", COMP_IDS.shorts, shOut, `--props=${shProps}`]);
  console.log(`\n全部出片完成！\n  - ${dyOut}\n  - ${shOut}`);
} else {
  console.log(
    [
      "\n下一步建议（先校准 offset 再渲染）：",
      `  1) Studio 预览微调 beatOffsetMs:  npx remotion studio --props=${dyProps}`,
      `  2) 导出抖音版:  npx remotion render ${COMP_IDS.douyin} ${dyOut} --props=${dyProps}`,
      `  3) 导出 Shorts 版: npx remotion render ${COMP_IDS.shorts} ${shOut} --props=${shProps}`,
      `  (或直接加 --render 参数一键导出双版本)`,
    ].join("\n"),
  );
}
