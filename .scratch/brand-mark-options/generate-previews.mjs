import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const out = resolve(".scratch/brand-mark-options");
await mkdir(out, { recursive: true });

const allowedImageTypes = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml",
  "image/x-icon",
  "image/vnd.microsoft.icon",
]);

const sites = [
  ["openai", "OpenAI", "openai.com"],
  ["anthropic", "Anthropic", "anthropic.com"],
  ["google-gemini", "Google Gemini", "ai.google.dev"],
  ["deepseek", "DeepSeek", "deepseek.com"],
  ["xai", "xAI", "x.ai"],
  ["volcengine-ark", "火山方舟", "volcengine.com"],
  ["stepfun", "阶跃星辰", "stepfun.com"],
  ["mistral", "Mistral AI", "mistral.ai"],
  ["aliyun-bailian", "阿里云百炼", "aliyun.com"],
  ["hunyuan", "腾讯混元", "cloud.tencent.com"],
  ["cohere", "Cohere", "cohere.com"],
  ["zhipu", "智谱 AI", "open.bigmodel.cn"],
  ["minimax", "MiniMax", "minimaxi.com"],
  ["reka", "Reka AI", "reka.ai"],
  ["baichuan", "百川智能", "baichuan-ai.com"],
  ["iflytek-spark", "讯飞星火", "xinghuo.xfyun.cn"],
  ["baidu-qianfan", "百度千帆", "qianfan.cloud.baidu.com"],
  ["ai21", "AI21 Labs", "ai21.com"],
  ["sensenova", "商汤日日新", "sensenova.cn"],
].map(([slug, name, domain]) => ({ slug, name, domain }));

async function response(url) {
  try {
    return await fetch(url, {
      signal: AbortSignal.timeout(12000),
      headers: { "user-agent": "Mozilla/5.0 (compatible; DirectoryBrandPreview/1.0)" },
      redirect: "follow",
    });
  } catch {
    return undefined;
  }
}

function iconUrlFromHtml(html, base) {
  const links = [...html.matchAll(/<link\b[^>]*>/gi)].map(([tag]) => tag);
  const candidates = links.flatMap((tag) => {
    const rel = tag.match(/\brel\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase() ?? "";
    const href = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
    return href && rel.split(/\s+/).includes("icon") ? [href] : [];
  });
  for (const href of candidates) {
    try {
      const url = new URL(href, base);
      if (url.protocol === "https:") return url.href;
    } catch {}
  }
  return new URL("/favicon.ico", base).href;
}

const results = await Promise.all(sites.map(async (site) => {
  const home = `https://${site.domain}/`;
  const page = await response(home);
  const pageText = page?.headers.get("content-type")?.includes("html")
    ? await page.text()
    : "";
  const iconUrl = iconUrlFromHtml(pageText, page?.url || home);
  const icon = await response(iconUrl);
  const bytes = icon && icon.ok ? Buffer.from(await icon.arrayBuffer()) : undefined;
  const type = icon?.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
  const safeImage =
    bytes?.length &&
    bytes.length < 250000 &&
    allowedImageTypes.has(type);
  return {
    ...site,
    homepage: page?.url || home,
    iconUrl,
    iconStatus: icon?.status ?? 0,
    iconType: type,
    image: safeImage
      ? `data:${type};base64,${bytes.toString("base64")}`
      : "",
  };
}));

await writeFile(resolve(out, "sources.json"), JSON.stringify(results.map(({ image, ...site }) => site), null, 2));
console.log(JSON.stringify(results.map(({ slug, iconUrl, iconStatus, iconType, image }) => ({ slug, iconUrl, iconStatus, iconType, bytes: image ? image.length : 0 })), null, 2));

const svgMark = (slug) => {
  const marks = {
    openai: '<path d="M12 2.7a4.2 4.2 0 0 0-7.4 2.7v.5a4.2 4.2 0 0 0-1 7.5l.5.3a4.2 4.2 0 0 0 2.1 6.3l.5.2a4.2 4.2 0 0 0 7.3 1.3l.4-.4a4.2 4.2 0 0 0 6.3-2.2l.2-.5a4.2 4.2 0 0 0 1.1-7.3l-.4-.4a4.2 4.2 0 0 0-2.2-6.3l-.5-.2A4.2 4.2 0 0 0 12 2.7Z" fill="none" stroke="currentColor" stroke-width="1.5"/>',
    anthropic: '<path d="M13.7 2 22 22h-4.3l-2-5.2H8.2L6.1 22H2L10.5 2h3.2Zm.6 11.2-2.5-6.5-2.7 6.5h5.2Z" fill="currentColor"/>',
    "google-gemini": '<path d="M12 1c.9 5.6 3.3 8.4 9 11-5.7 2.6-8.1 5.4-9 11-1-5.6-3.4-8.4-9-11 5.6-2.6 8-5.4 9-11Z" fill="currentColor"/>',
    deepseek: '<path d="M4 5h7v2H6v3h5v2H6v3h5v2H4V5Zm9 0h3c3.6 0 5 1.4 5 4s-1.4 4-5 4h-1v5h-2V5Zm2 2v4h1c2 0 3-.5 3-2s-1-2-3-2h-1Z" fill="currentColor"/>',
    xai: '<path d="M3 3h5l13 18h-5L3 3Zm0 18 7-9 2.6 3.6-4.2 5.4H3Zm10.4-10.7L17.5 3H22l-6.1 8.3-2.5-3Z" fill="currentColor"/>',
    mistral: '<path d="M3 4h5v4h4V4h5v4h4V4h2v16h-5v-5h-5v5H8v-5H3V4Zm5 6H5v3h3v-3Zm9 0h-5v3h5v-3Z" fill="currentColor"/>',
    cohere: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="12" cy="12" r="3" fill="currentColor"/>',
    minimax: '<path d="M4 5h16v3H4V5Zm0 5h10v3H4v-3Zm0 5h7v3H4v-3Z" fill="currentColor"/>',
    ai21: '<path d="M4 18 11 4h2l7 14h-4l-1.1-2.5H9.2L8 18H4Zm6.6-5.5h2.8L12 9.2l-1.4 3.3Z" fill="currentColor"/>',
  };
  return marks[slug] || "";
};

const initials = {
  openai: "OA", anthropic: "AN", "google-gemini": "G", openrouter: "OR",
  deepseek: "DS", siliconflow: "SF", groq: "GQ", "together-ai": "TA",
};

const intros = {
  "self-hosted": {
    eyebrow: "SELF-HOSTED ASSETS",
    title: "Official marks, kept close",
    subtitle: "Official-site favicons collected into a local asset set. The page renders immediately and has no icon-service dependency.",
    rationale: "推荐｜将审核后的官方站点图标随站点一起自托管。首屏、隐私边界和可用性由目录站控制，适合只需覆盖 19 个已发布条目的规模。",
    shape: "square",
    source: "素材来自下方逐项列出的官方站点首页所声明的 favicon。预览将素材内嵌以保证 HTML 离线可开。",
    icon: (site) => site.image ? `<img src="${site.image}" alt="" />` : `<span class="initial">${site.initial}</span>`,
  },
  "service": {
    eyebrow: "THIRD-PARTY ICON SERVICE",
    title: "Let a service resolve each domain",
    subtitle: "A favicon endpoint turns a registrable domain into an image. This preview uses saved service responses so the HTML itself stays portable.",
    rationale: "可行｜接第三方图标服务可省去图标采集和更新，但每次访问都引入供应商可用性、域名泄露、速率限制和内容变化，视觉上仍受上游 favicon 质量影响。若采用应由服务端/CDN 缓存，避免每个访客直连。",
    shape: "rounded",
    source: "每个图标均由 Google S2 favicon endpoint 按官方 registrable domain 获取并在预览中内嵌。此接口没有纳入产品运行时。",
    icon: (site) => site.serviceImage ? `<img src="${site.serviceImage}" alt="" />` : `<span class="initial">${site.initial}</span>`,
  },
  "monogram": {
    eyebrow: "LOCAL MONOGRAM SYSTEM",
    title: "A consistent mark at every size",
    subtitle: "Draw simple identity marks locally, with a stable initial fallback for the long tail. No image requests or asset refresh job.",
    rationale: "可行｜沿用纯本地渲染，把颜色和几何形状整理为统一的小尺寸标记。可读性和暗色模式最稳定，代价是无法直接展示各品牌官方标志。",
    shape: "glyph",
    source: "字形基于站点名称，本地 SVG 仅为设计示意，不代表官方商标。OpenAI、Anthropic、Gemini、DeepSeek、xAI、Mistral、Cohere、MiniMax、AI21 使用简化符号，其余用名称缩写。",
    icon: (site) => svgMark(site.slug) ? `<svg viewBox="0 0 24 24" aria-hidden="true">${svgMark(site.slug)}</svg>` : `<span class="initial">${site.initial}</span>`,
  },
};

for (const site of results) {
  site.initial = initials[site.slug] || [...site.name].slice(0, 2).join("").toUpperCase();
  const serviceUrl = `https://www.google.com/s2/favicons?domain_url=${encodeURIComponent(`https://${site.domain}`)}&sz=64`;
  site.serviceUrl = serviceUrl;
  const service = await response(serviceUrl);
  if (service?.ok) {
    const bytes = Buffer.from(await service.arrayBuffer());
    const type = service.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
    site.serviceImage =
      bytes.length < 250000 && allowedImageTypes.has(type)
        ? `data:${type};base64,${bytes.toString("base64")}`
        : "";
  } else {
    site.serviceImage = "";
  }
}
await writeFile(resolve(out, "sources-service.json"), JSON.stringify(results.map(({ slug, name, domain, serviceUrl, serviceImage }) => ({ slug, name, domain, serviceUrl, retrieved: Boolean(serviceImage) })), null, 2));

for (const [direction, config] of Object.entries(intros)) {
  const cards = results.map((site) => `
    <article class="site">
      <div class="mark m40 ${config.shape}" data-site="${site.slug}" data-initial="${site.initial}">${config.icon(site)}</div>
      <div class="site-info"><strong>${site.name}</strong><span>${site.domain}</span></div>
      <div class="samples" aria-label="尺寸示例"><span class="mark m32 ${config.shape}">${config.icon(site)}</span><span class="mark m24 ${config.shape}">${config.icon(site)}</span><span class="mark m16 ${config.shape}">${config.icon(site)}</span></div>
    </article>`).join("");
  const sourceList = results.map((site) => `<li><span>${site.name}</span><a href="${site.homepage}" target="_blank" rel="noreferrer">官方首页</a><a href="${direction === "service" ? site.serviceUrl : site.iconUrl}" target="_blank" rel="noreferrer">${direction === "service" ? "服务响应" : "favicon 源"}</a></li>`).join("");
  const html = `<!doctype html>
<html lang="zh-CN" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${config.title} · AI API Directory</title><style>
*{box-sizing:border-box}html{color-scheme:light dark}body{margin:0;background:var(--page);color:var(--text);font:14px/1.5 Inter,"Segoe UI",sans-serif;transition:background .2s,color .2s}html[data-theme="light"]{--page:#f5f5f2;--panel:#fff;--text:#18191b;--muted:#71757d;--border:#e6e7e4;--tile:#fff;--mark-fallback:#303643;--mark-fallback-text:#fff;--accent:#325de6;--tag-bg:#e8ecfa;--tag-text:#2946a2}html[data-theme="dark"]{--page:#111315;--panel:#181b1e;--text:#f2f3f4;--muted:#a3a7ad;--border:#2a2e32;--tile:#fff;--mark-fallback:#dfe6f2;--mark-fallback-text:#16191d;--accent:#9bb0ff;--tag-bg:#242d47;--tag-text:#bdcaff}.wrap{max-width:1120px;margin:auto;padding:48px 36px 64px}.top{display:flex;align-items:center;justify-content:space-between;margin-bottom:54px}.brand{font-size:13px;font-weight:700;letter-spacing:.02em}.brand i{display:inline-block;width:8px;height:8px;border-radius:50%;background:#636d82;margin-right:9px}.theme{border:1px solid var(--border);background:var(--panel);color:var(--text);border-radius:999px;padding:8px 13px;font:inherit;cursor:pointer}.eyebrow{color:var(--accent);font-size:11px;font-weight:750;letter-spacing:.13em}.hero{display:flex;align-items:flex-end;justify-content:space-between;gap:30px;margin-bottom:26px}.hero h1{font-size:clamp(29px,4vw,42px);letter-spacing:-.045em;line-height:1.08;margin:10px 0 12px;font-weight:650}.hero p{margin:0;max-width:640px;color:var(--muted);font-size:15px}.controls{display:flex;gap:8px;flex-shrink:0}.controls button{border:1px solid var(--border);background:var(--panel);color:var(--text);border-radius:8px;padding:8px 12px;font:inherit;cursor:pointer}.controls button[aria-pressed="true"]{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent) inset}.legend{display:flex;align-items:center;gap:14px;color:var(--muted);font-size:12px;margin:0 0 18px}.legend .mark{display:inline-grid;vertical-align:middle;margin-right:4px}.legend .broken{font-size:9px}.directory{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1px;border:1px solid var(--border);border-radius:14px;overflow:hidden;background:var(--border)}.site{min-width:0;min-height:88px;display:flex;align-items:center;gap:12px;padding:14px;background:var(--panel)}.mark{width:40px;height:40px;display:grid;place-items:center;flex:none;overflow:hidden;background:var(--tile);border:1px solid #e8e9eb;border-radius:10px;color:#17191e}.mark img{width:100%;height:100%;object-fit:contain;padding:7px}.mark svg{width:21px;height:21px}.mark .initial{font-size:12px;font-weight:720;letter-spacing:-.04em}.site-info{min-width:0;display:flex;flex-direction:column;gap:3px;flex:1}.site-info strong{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.site-info span{font-family:"SFMono-Regular",Consolas,monospace;font-size:10px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.samples{display:flex;align-items:center;gap:5px;margin-left:auto}.samples .mark{border-radius:7px}.m32{width:32px;height:32px}.m24{width:24px;height:24px;border-radius:6px!important}.m16{width:16px;height:16px;border-radius:4px!important}.m32 img{padding:5px}.m24 img{padding:3px}.m16 img{padding:1px}.m32 .initial{font-size:10px}.m24 .initial{font-size:8px}.m16 .initial{font-size:6px}.m16 svg{width:12px;height:12px}.m24 svg{width:15px;height:15px}.shape.rounded{border-radius:50%}.glyph{background:color-mix(in srgb,var(--accent),var(--panel) 92%);border:1px solid color-mix(in srgb,var(--accent),var(--border) 82%);color:var(--accent)}.glyph .initial{color:var(--accent)}.glyph.m16 svg{width:11px;height:11px}.broken img{display:none}.broken:after{content:attr(data-fallback);display:grid;place-items:center;width:100%;height:100%;color:var(--mark-fallback-text);background:var(--mark-fallback);font-size:11px;font-weight:700}.samples .broken:after{font-size:7px}.below{display:grid;grid-template-columns:1.2fr .8fr;gap:30px;margin-top:24px}.note{background:var(--panel);border:1px solid var(--border);border-radius:12px;padding:18px 20px}.note h2{font-size:13px;margin:0 0 9px;letter-spacing:-.01em}.note p{color:var(--muted);font-size:13px;margin:0}.source-details{margin-top:28px;border-top:1px solid var(--border);padding-top:18px}.source-details summary{font-size:12px;font-weight:650;cursor:pointer}.sources{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));list-style:none;padding:14px 0 0;margin:0;gap:7px 18px}.sources li{display:flex;justify-content:space-between;gap:8px;color:var(--muted);font-size:11px}.sources a{color:var(--accent);text-decoration:none}.foot{margin-top:30px;color:var(--muted);font-size:11px}.status{min-height:20px;color:var(--muted);font-size:11px}@media(max-width:850px){.directory{grid-template-columns:repeat(2,minmax(0,1fr))}.hero{align-items:flex-start;flex-direction:column}.sources{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:560px){.wrap{padding:26px 16px 40px}.top{margin-bottom:36px}.directory{grid-template-columns:1fr}.below{grid-template-columns:1fr}.samples{gap:3px}.site{padding:12px}.sources{grid-template-columns:1fr}}
</style></head><body><main class="wrap"><header class="top"><div class="brand"><i></i>AI API DIRECTORY <span style="color:var(--muted);font-weight:450">/ ICON STUDY</span></div><button id="theme" class="theme" type="button">切换深色</button></header><div class="hero"><div><div class="eyebrow">${config.eyebrow} · 19 个已发布站点</div><h1>${config.title}</h1><p>${config.subtitle}</p></div><div class="controls"><button type="button" data-state="all" aria-pressed="true">正常图标</button><button type="button" data-state="mixed" aria-pressed="false">模拟加载失败</button></div></div><div class="legend"><span><span class="mark m40" style="width:16px;height:16px;border-radius:4px"></span>16 px</span><span><span class="mark m40" style="width:24px;height:24px;border-radius:5px"></span>24 px</span><span><span class="mark m40" style="width:32px;height:32px;border-radius:7px"></span>32 px</span><span><span class="mark m40"></span>40 px</span><span>站点行展示 40 px，右侧依次展示 32 / 24 / 16 px</span></div><section class="directory">${cards}</section><div id="state" class="status" aria-live="polite"></div><section class="below"><article class="note"><h2>方案说明</h2><p>${config.rationale}</p></article><article class="note"><h2>深色与失败回落</h2><p>深色：页面和内容区切换深色令牌，logo 放在白色底板上以保留原始色彩；本地缩写使用主题自适应对比色。失败：保持标记尺寸、边框和圆角，缺图时显示站点缩写，布局不跳动。</p></article></section><details class="source-details"><summary>素材来源与官方 favicon 地址</summary><p class="foot">${config.source}</p><ul class="sources">${sourceList}</ul></details><p class="foot">方向 ${direction} · 静态、可离线打开的 HTML 预览 · 按钮可切换主题和模拟图标失败。</p></main><script>
document.querySelector('#theme').addEventListener('click',()=>{const html=document.documentElement;const dark=html.dataset.theme==='light';html.dataset.theme=dark?'dark':'light';document.querySelector('#theme').textContent=dark?'切换浅色':'切换深色'});document.querySelectorAll('[data-state]').forEach(button=>button.addEventListener('click',()=>{const failed=button.dataset.state==='mixed';document.querySelectorAll('[data-state]').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));const marks=[...document.querySelectorAll('.site .mark.m40')];marks.forEach((mark,index)=>{const shouldFail=failed&&(index===2||index===8||index===13);mark.classList.toggle('broken',shouldFail);if(shouldFail){mark.dataset.fallback=mark.dataset.initial}else delete mark.dataset.fallback});document.querySelector('#state').textContent=failed?'已模拟 3 个图标加载失败，缩写回落保持原尺寸。':'全部图标恢复正常。'}));
</script></body></html>`;
  await writeFile(resolve(out, `${direction}.html`), html);
}
