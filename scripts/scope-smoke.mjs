#!/usr/bin/env node
// Verify the standalone production artifact, not the dev server or upstream demo.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { createScopeHost } from "./scope-host.mjs";

const listener = await createScopeHost({ dir: "dist", port: 0, host: "127.0.0.1", ancestors: "https://model.scope.cloud" });
const server = { url: `http://127.0.0.1:${listener.port}/`, close: listener.close };
let browser;
try {
  browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 }, acceptDownloads: true, colorScheme: "light",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  const errors = [];
  const foreignRequests = [];
  const origin = new URL(server.url).origin;
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (["https:", "http:"].includes(url.protocol) && url.origin !== origin) foreignRequests.push(url.origin);
  });
  const response = await page.goto(`${server.url}?io=basic&autosave=0`);
  assert.equal(response.headers()["content-security-policy"], "frame-ancestors https://model.scope.cloud");
  const vp = page.locator("main.vp");
  await page.waitForSelector('main.vp[data-kernel="ready"]');
  await page.waitForSelector('main.vp[data-view="iso"][data-projection="parallel"]');
  assert.match(await page.title(), /Scope Model/);
  assert.equal(await page.locator(".brand").textContent(), "Scope Model");
  assert.equal(await page.getByRole("group", {name:"Camera orientation"}).count(),0);
  assert.equal(await page.getByRole("note", { name: "About this demo" }).count(), 0);
  assert.equal(await page.getByRole("button", { name: "Plugins", exact: true }).count(), 0);
  assert.equal(await page.getByRole("tab", { name: "Plugins", exact: true }).count(), 0);
  assert.ok(await vp.getByText("Units: mm", { exact: true }).isVisible(), "fresh viewer must start in millimetres");
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content");
  assert.ok(csp.split(";").map((s) => s.trim()).includes("connect-src 'self'"));
  for (const name of ["LICENSE-MIT", "LICENSE-APACHE", "THIRD-PARTY.md", "SCOPE-MODEL.txt"]) {
    assert.ok((await page.request.get(`${server.url}licenses/${name}`)).ok(), `missing ${name}`);
  }

  async function typeLine(text) {
    await page.keyboard.type(text);
    await page.keyboard.press("Enter");
  }
  async function menu(top, item) {
    await page.getByRole("button", { name: top, exact: true }).click();
    await page.getByRole("menuitem", { name: new RegExp(`^${item}`) }).first().click();
  }
  async function assertBox() {
    await page.waitForSelector('main.vp[data-objects="1"][data-watertight="true"]');
    assert.ok(Math.abs(Number(await vp.getAttribute("data-volume")) - 0.001) < 1e-8, "expected a 200 x 100 x 50 mm solid");
  }

  await page.mouse.move(1, 1);
  await page.keyboard.press("r");
  await typeLine("200,100");
  await page.waitForSelector('main.vp[data-triangles="2"]');
  await page.keyboard.press("p");
  await typeLine("50");
  await page.locator("#hint").filter({ hasText: "Extruded" }).waitFor();
  await assertBox();
  mkdirSync("scope-smoke", { recursive: true });
  await page.screenshot({ path: "scope-smoke/metric-box.png" });

  const [download] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("Control+s")]);
  const saved = readFileSync(await download.path());
  assert.ok(download.suggestedFilename().endsWith(".shz") && saved.length > 100);
  await menu("File", "New");
  await page.waitForSelector('main.vp[data-objects="0"]');
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), menu("File", "Open")]);
  await chooser.setFiles({ name: download.suggestedFilename(), mimeType: "application/octet-stream", buffer: saved });
  await assertBox();

  // Professional metric drawing sheets, using the same kernel and native document.
  const modelMode = page.locator('.sheet-tabs .mode-switch [data-mode="model"]');
  const sheetsMode = page.locator('.scenes:not(.sheet-tabs) .mode-switch [data-mode="sheets"]');
  const addSheet = page.getByRole("button", { name: "Add a sheet", exact: true }).first();
  const paperSelect = page.getByRole("combobox", { name: "Paper size" });
  const sheetText = page.getByTestId("sheet-svg").locator("text");
  const waitPaper = (w,h) => page.waitForFunction(([w,h]) => {
    const r = window.__sawhorse.sheet.render();
    return r && Math.abs(r.size[0]-w)<1e-9 && Math.abs(r.size[1]-h)<1e-9;
  },[w,h]);
  const sheetField = async (name,value) => {
    const f = page.getByRole("textbox",{name,exact:true});
    await f.fill(value);
    await f.press("Enter");
    await sheetText.filter({hasText:value}).first().waitFor({state:"attached"});
  };
  await sheetsMode.click();
  await addSheet.click();
  await waitPaper(.420,.297);
  assert.equal(await paperSelect.inputValue(),"a3");
  await page.getByRole("combobox", {name:"Shows"}).selectOption("std:top");
  const [p,q] = await page.evaluate(() => [[.04,.04],[.24,.16]].map(p => window.__sawhorse.sheet.toClient(p)));
  assert.ok(p && q);
  await page.mouse.move(p[0],p[1]);
  await page.mouse.down();
  await page.mouse.move(q[0],q[1],{steps:8});
  await page.mouse.up();
  const scale = page.getByTestId("item-props").getByRole("combobox",{name:"Scale"});
  await scale.selectOption("1:100");
  await page.waitForFunction(() => window.__sawhorse.sheet.render()?.viewports[0]?.factor === .01);
  await sheetText.filter({hasText:"PLAN 1:100"}).first().waitFor({state:"attached"});
  const waitFrame = () => page.waitForFunction(() => {
    const v = window.__sawhorse.sheet.render()?.viewports[0];
    return v && Math.abs(v.factor-.01)<1e-10 && v.rect.every((n,i) => Math.abs(n-[.045,.05,.18,.12][i])<1e-9);
  });
  for (const [name,value] of [["Frame X","45"],["Frame Y","50"],["Frame width","180"],["Frame height","120"]]) {
    const f = page.getByRole("textbox",{name,exact:true});
    await f.fill(value);
    await f.press("Enter");
  }
  await waitFrame();
  const layout = page.getByRole("combobox",{name:"Title block layout"});
  assert.equal(await layout.inputValue(),"architectural");
  await sheetField("Studio","Example studio");
  await sheetField("Project number","24-001");
  await sheetField("Project","Scope sheet QA");
  await sheetField("Drawn by","DC");
  await sheetField("Title","General arrangement");
  await sheetField("Drawing number","A-001");
  await sheetField("Checked by","AB");
  await sheetField("Drawing status","For review");
  await sheetField("Revision","P01");
  await layout.selectOption("classic");
  await page.getByRole("textbox",{name:"Sheet",exact:true}).waitFor();
  assert.equal(await page.getByRole("textbox",{name:"Studio",exact:true}).count(),0);
  await layout.selectOption("architectural");
  await page.getByRole("textbox",{name:"Studio",exact:true}).waitFor();
  await sheetText.filter({hasText:"Example studio"}).first().waitFor({state:"attached"});
  assert.equal(await page.getByRole("textbox",{name:"Drawing status",exact:true}).inputValue(),"For review");
  await page.screenshot({path:"scope-smoke/architectural-a3.png"});
  await addSheet.click();
  await page.locator('.sheet-tabs [data-sheet="Sheet 2"][aria-selected="true"]').waitFor();
  await page.getByRole("textbox",{name:"Project",exact:true}).waitFor();
  await page.waitForFunction(() => document.querySelector('input[aria-label="Project"]')?.value === "Scope sheet QA");
  assert.equal(await page.getByRole("textbox",{name:"Drawn by",exact:true}).inputValue(),"DC");
  assert.equal(await page.getByRole("textbox",{name:"Revision",exact:true}).inputValue(),"");
  assert.equal(await page.getByRole("textbox",{name:"Drawing number",exact:true}).inputValue(),"");
  assert.equal(await page.getByRole("textbox",{name:"Studio",exact:true}).inputValue(),"Example studio");
  assert.equal(await page.getByRole("textbox",{name:"Project number",exact:true}).inputValue(),"24-001");
  assert.equal(await page.getByRole("textbox",{name:"Checked by",exact:true}).inputValue(),"");
  assert.equal(await page.getByRole("textbox",{name:"Drawing status",exact:true}).inputValue(),"");
  await paperSelect.selectOption("a0");
  await waitPaper(1.189,.841);
  await paperSelect.selectOption("a1");
  await waitPaper(.841,.594);
  await page.getByRole("radio",{name:"Portrait"}).click();
  await waitPaper(.594,.841);
  await page.getByRole("radio",{name:"Landscape"}).click();
  await waitPaper(.841,.594);
  await sheetField("Title","Elevations");
  const [sheetPdf] = await Promise.all([page.waitForEvent("download"),page.locator('[data-export="pdf-all"]').click()]);
  const pdfBytes = readFileSync(await sheetPdf.path()).toString("latin1");
  assert.ok(pdfBytes.startsWith("%PDF-"));
  for (const v of ["Example studio","24-001","A-001","P01","AB","For review"]) assert.ok(pdfBytes.includes("(" + v + ") Tj"), `PDF title block missing ${v}`);
  const sizes = [...pdfBytes.matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)].map(m=>[Number(m[1]),Number(m[2])]);
  assert.equal(sizes.length,2);
  for (const [i,[w,h]] of [[.420,.297],[.841,.594]].entries()) {
    assert.ok(Math.abs(sizes[i][0]-w*72/.0254)<.1 && Math.abs(sizes[i][1]-h*72/.0254)<.1,"PDF page size must equal sheet paper size");
  }
  await modelMode.click();
  await assertBox();
  const [drawingDownload] = await Promise.all([page.waitForEvent("download"),page.keyboard.press("Control+s")]);
  const drawingFile = readFileSync(await drawingDownload.path());
  await menu("File","New");
  await page.waitForSelector('main.vp[data-objects="0"]');
  const [drawingChooser] = await Promise.all([page.waitForEvent("filechooser"),menu("File","Open")]);
  await drawingChooser.setFiles({name:"Drawing sheets.shz",mimeType:"application/octet-stream",buffer:drawingFile});
  await assertBox();
  await sheetsMode.click();
  await page.locator('.sheet-tabs [data-sheet="Sheet 2"]').click();
  await waitPaper(.841,.594);
  assert.equal(await paperSelect.inputValue(),"a1");
  await page.locator('.sheet-tabs [data-sheet="Sheet 1"]').click();
  await waitPaper(.420,.297);
  await page.waitForFunction(() => window.__sawhorse.sheet.render()?.viewports[0]?.factor === .01);
  await sheetText.filter({hasText:"General arrangement"}).first().waitFor({state:"attached"});
  await sheetText.filter({hasText:"PLAN 1:100"}).first().waitFor({state:"attached"});
  await waitFrame();
  for (const v of ["Example studio","24-001","A-001","P01","AB","For review"]) await sheetText.filter({hasText:v}).first().waitFor({state:"attached"});
  console.log("Professional sheets: paper, scales, exact viewport frames, architectural and classic title block, inherited project details, vector PDF content/size and native roundtrip passed.");
  await modelMode.click();

  // A separate dark browser context also starts in Scope's metric mode.
  const dark = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "dark" });
  const darkPage = await dark.newPage();
  await darkPage.goto(`${server.url}?autosave=0`);
  await darkPage.waitForSelector('main.vp[data-kernel="ready"]');
  await darkPage.screenshot({ path: "scope-smoke/dark.png" });
  await dark.close();

  // Both production HTTPS origins are served from local fixtures by the test,
  // avoiding mixed-content/local-network restrictions while still checking the
  // real CSP, relative WASM/worker assets and cross-origin message boundary.
  const embeddedContext = await browser.newContext({ viewport: {width:1440,height:900}, colorScheme:"light", serviceWorkers:"block" });
  const embedded = await embeddedContext.newPage();
  const parentUrl = "https://model.scope.cloud/scope-workspace-test";
  const editorOrigin = "https://sawhorse.model.scope.cloud";
  await embeddedContext.route("**/*", async (route) => {
    const request = new URL(route.request().url());
    if (request.href === parentUrl) {
      return route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><script>window.addEventListener("message", e => { if (e.origin === "${editorOrigin}" && e.source === document.getElementById("editor").contentWindow && e.data?.type === "scope.model.workspace.ready.v1") document.body.dataset.ready = "true"; });</script><iframe id="editor" style="width:100%;height:780px;border:0" src="${editorOrigin}/?embed=scope&theme=light&autosave=0&view=persp"></iframe>`,
      });
    }
    if (request.origin !== editorOrigin) return route.abort();
    // Serve the exact built static artifact including its security headers.
    const response = await fetch(new URL(request.pathname + request.search, server.url));
    return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
  });
  const embeddedErrors = [];
  embedded.on("pageerror", error => embeddedErrors.push(error.message));
  embedded.on("requestfailed", request => console.log("Embedded request failed:", new URL(request.url()).pathname, request.failure()?.errorText));
  await embedded.goto(parentUrl);
  const frame = embedded.frameLocator("#editor");
  await frame.locator('main.vp[data-kernel="ready"]').waitFor();
  assert.equal(await frame.locator(".brand").count(), 0);
  assert.equal(await frame.locator("html").getAttribute("data-scope-workspace"), "true");
  await frame.locator('main.vp[data-view="persp"][data-projection="perspective"]').waitFor();
  assert.equal(await frame.getByRole("button", { name: "Persp", exact: true }).getAttribute("aria-pressed"), "true");
  // Exercise the real project-menu bridge against the routed parent fixture: no live
  // account, network request or customer file. First save is available before a project.
  const projectChannel = "scope.model.project-menu.v1";
  await embedded.evaluate(({channel, origin}) => {
    window.addEventListener("message", e => {
      const editor = document.getElementById("editor");
      if (e.origin !== origin || e.source !== editor.contentWindow || e.data?.type !== channel) return;
      if (e.data.action === "ready") document.body.dataset.projectMenuReady = "true";
      else document.body.dataset.projectAction = e.data.action;
    });
    document.getElementById("editor").contentWindow.postMessage({
      type: channel, action: "state", enabled: false, openEnabled: true,
      saveEnabled: true, projectSaveCommands: true
    }, origin);
  }, {channel: projectChannel, origin: editorOrigin});
  await embedded.locator('body[data-project-menu-ready="true"]').waitFor();
  const fileButton = frame.getByRole("button", { name: "File", exact: true });
  const fileMenu = frame.getByRole("menu", { name: "File", exact: true });
  const projectItem = label => fileMenu.getByText(label, {exact:true}).locator("..");
  await fileButton.click();
  assert.equal(await projectItem("Save").isEnabled(), true);
  assert.equal(await projectItem("Save As…").isEnabled(), true);
  assert.equal(await projectItem("Open from project…").isEnabled(), true);
  assert.equal(await projectItem("Project recovery…").isDisabled(), true);
  assert.equal(await projectItem("Download .shz").isEnabled(), true);
  await projectItem("Save").click();
  await embedded.locator('body[data-project-action="save"]').waitFor();
  await fileButton.click();
  await projectItem("Save As…").click();
  await embedded.locator('body[data-project-action="saveAs"]').waitFor();
  // Focus the actual editor document through its menu. Closing that menu must not
  // turn its Escape into a second command or consume the next save shortcut.
  await fileButton.click();
  await embedded.keyboard.press("Escape");
  await fileMenu.waitFor({state:"detached"});
  await embedded.keyboard.press("Control+s");
  await embedded.locator('body[data-project-action="save"]').waitFor();
  await embedded.keyboard.press("Control+Shift+s");
  await embedded.locator('body[data-project-action="saveAs"]').waitFor();
  // The compass is a projection of the real camera and its face buttons use real views.
  const compass = frame.getByRole("group", {name:"Camera orientation"});
  await compass.waitFor();
  // The cube floats directly above the viewport; only the view selector has a surface.
  const floatingStyle = await compass.evaluate(el=>{
    const s=getComputedStyle(el);
    const trigger=getComputedStyle(el.querySelector(".scope-orientation-trigger"));
    return {background:s.backgroundColor,border:s.borderTopWidth,shadow:s.boxShadow,triggerBorder:trigger.borderTopWidth,triggerRadius:trigger.borderTopLeftRadius,gap:s.rowGap};
  });
  assert.equal(floatingStyle.background,"rgba(0, 0, 0, 0)");
  assert.equal(floatingStyle.border,"0px");
  assert.equal(floatingStyle.shadow,"none");
  assert.equal(floatingStyle.triggerBorder,"1px");
  assert.equal(floatingStyle.triggerRadius,"8px");
  assert.equal(floatingStyle.gap,"4px");
  const facesOf = () => compass.locator("[data-cube-face]").evaluateAll(els=>els.map(el=>el.dataset.cubeFace).sort());
  const setCompass = async id => {
    await compass.getByRole("button",{name:"Choose orientation view"}).click();
    await compass.locator(`[data-orient-view="${id}"]`).click();
    await frame.locator(`main.vp[data-view="${id}"]`).waitFor();
    await frame.locator(`.scope-orientation[data-orientation-view="${id}"]`).waitFor();
  };
  assert.deepEqual(await facesOf(), ["front","left","top"]);
  await compass.locator('[data-cube-face="front"] polygon').click();
  await frame.locator('main.vp[data-view="front"][data-projection="parallel"]').waitFor();
  await frame.locator('.scope-orientation[data-orientation-view="front"]').waitFor();
  assert.deepEqual(await facesOf(), ["front"]);
  // Bevels represent distinct camera directions, not decorative subdivisions.
  assert.equal(await compass.locator('[data-cube-kind="edge"]').count(),4);
  assert.equal(await compass.locator('[data-cube-kind="corner"]').count(),4);
  assert.match(await compass.locator('.scope-cube-outline').getAttribute("d"), / Q /);
  const assertDirection = async expected => {
    const c = await frame.locator("main.vp").evaluate(()=>window.__sawhorse.camera());
    const delta=c.eye.map((x,i)=>x-c.target[i]);
    const len=Math.hypot(...delta);
    assert.ok(delta.every((x,i)=>Math.abs(x/len-expected[i])<.001),`Camera direction ${delta} does not match ${expected}`);
    assert.equal(c.projection,"parallel");
  };
  await compass.locator('[data-cube-region="top-front"] polygon').click();
  await compass.locator('[data-cube-region="top-front"][aria-pressed="true"]').waitFor();
  await assertDirection([0,-Math.SQRT1_2,Math.SQRT1_2]);
  await compass.locator('[data-cube-region="top-front-right"]').press("Enter");
  await compass.locator('[data-cube-region="top-front-right"][aria-pressed="true"]').waitFor();
  await assertDirection([1/Math.sqrt(3),-1/Math.sqrt(3),1/Math.sqrt(3)]);
  assert.equal(await compass.getByRole("button",{name:"Choose orientation view"}).getAttribute("title"),"Top Front Right");
  await setCompass("front");
  for(const id of ["back","left","right","bottom","top"]){
    await setCompass(id);
    assert.deepEqual(await facesOf(), [id]);
    assert.equal(await frame.locator("main.vp").getAttribute("data-projection"),"parallel");
  }
  await setCompass("iso");
  assert.deepEqual(await facesOf(), ["front","left","top"]);
  await setCompass("persp");
  assert.equal(await frame.locator("main.vp").getAttribute("data-projection"),"perspective");
  const compassGeometry = () => compass.locator("[data-cube-face] polygon").evaluateAll(els=>els.map(el=>el.getAttribute("points")).join("|"));
  const beforeOrbit = await compassGeometry();
  const canvasBounds = await frame.locator("#cv").boundingBox();
  await embedded.mouse.move(canvasBounds.x+canvasBounds.width/2,canvasBounds.y+canvasBounds.height/2);
  await embedded.mouse.down({button:"middle"});
  await embedded.mouse.move(canvasBounds.x+canvasBounds.width/2+90,canvasBounds.y+canvasBounds.height/2+35,{steps:8});
  await embedded.mouse.up({button:"middle"});
  await frame.locator('main.vp[data-view="custom"]').waitFor();
  await frame.locator('.scope-orientation[data-orientation-view="custom"]').waitFor();
  assert.notEqual(await compassGeometry(),beforeOrbit);
  await setCompass("persp");
  const orientationTrigger = compass.getByRole("button",{name:"Choose orientation view"});
  assert.equal(await orientationTrigger.evaluate(el=>el.matches(":focus-visible")),false);
  await orientationTrigger.click();
  const orientationMenu = compass.getByRole("group",{name:"Standard camera views"});
  await orientationMenu.waitFor();
  assert.equal(await orientationMenu.getByRole("group",{name:"3D views"}).getByRole("button").count(),2);
  assert.equal(await orientationMenu.getByRole("group",{name:"Orthographic views"}).getByRole("button").count(),6);
  assert.equal(await orientationMenu.locator('[data-orient-view="persp"]').getAttribute("aria-pressed"),"true");
  await embedded.screenshot({path:"scope-smoke/orientation-menu.png"});
  await orientationTrigger.press("Escape");
  await orientationMenu.waitFor({state:"detached"});
  assert.equal(await orientationTrigger.evaluate(el=>document.activeElement===el),true);
  await orientationTrigger.press("Enter");
  await orientationMenu.waitFor();
  await orientationMenu.locator('[data-orient-view="top"]').press("Enter");
  await frame.locator('main.vp[data-view="top"]').waitFor();
  assert.equal(await orientationTrigger.evaluate(el=>document.activeElement===el),true);
  await setCompass("persp");
  await embedded.screenshot({path:"scope-smoke/orientation-cube.png"});

  await frame.getByRole("button", { name: "Iso", exact: true }).click();
  await frame.locator('main.vp[data-view="iso"][data-projection="parallel"]').waitFor();
  await frame.getByRole("button", { name: "File", exact: true }).click();
  await frame.getByRole("menuitem", { name: /^New/ }).first().click();
  await frame.locator('main.vp[data-view="persp"][data-projection="perspective"]').waitFor();

  // Every core tool fits, at ordinary, tall, short and narrow window sizes.
  async function assertRailFits(width, height, expectedColumns) {
    await embedded.locator("#editor").evaluate((el, size) => {
      el.style.width = size.width + "px"; el.style.height = size.height + "px";
    }, {width, height});
    if (expectedColumns) await frame.locator(`.scope-adaptive-rail[data-columns="${expectedColumns}"]`).waitFor();
    const palette = frame.locator(".scope-adaptive-rail");
    // Allow the ResizeObserver to settle after changing iframe dimensions.
    await palette.evaluate(el => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const result = await palette.evaluate(el => {
      const bounds = el.getBoundingClientRect();
      const tools = [...el.querySelectorAll(".tool")];
      return { count: tools.length, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth,
        allInside: tools.every(tool => {
          const r = tool.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top >= bounds.top - 1 && r.bottom <= bounds.bottom + 1 && r.left >= bounds.left - 1 && r.right <= bounds.right + 1;
        }) };
    });
    assert.equal(result.count, 18);
    assert.ok(result.allInside && result.scrollHeight <= result.clientHeight + 1 && result.scrollWidth <= result.clientWidth + 1, JSON.stringify({width,height,...result}));
  }
  await assertRailFits(1440, 780, 2);
  await assertRailFits(1440, 1100, 1);
  await assertRailFits(1440, 560, 2);
  await assertRailFits(700, 780);
  assert.ok(await compass.evaluate(el=>{
    const r=el.getBoundingClientRect(), vp=el.closest("main.vp").getBoundingClientRect();
    return r.left>=vp.left && r.right<=vp.right && r.top>=vp.top && r.bottom<=vp.bottom;
  }));
  await assertRailFits(1440, 780, 2);
  assert.equal(await frame.getByRole("button", { name: "Undo", exact: true }).isDisabled(), true);
  assert.equal(await frame.getByRole("button", { name: "Redo", exact: true }).isDisabled(), true);
  await frame.getByRole("button", { name: "Fit model to view", exact: true }).click();
  await frame.getByRole("button", { name: "Rectangle", exact: true }).click();
  assert.equal(await frame.getByRole("button", { name: "Rectangle", exact: true }).getAttribute("aria-pressed"), "true");
  await frame.getByRole("button", { name: "Select", exact: true }).click();

  await frame.getByRole("button", { name: "Hide properties panels" }).click();
  assert.equal(await frame.getByRole("complementary", { name: "Panels" }).isVisible(), false);
  await frame.getByRole("button", { name: "Show properties panels" }).click();
  assert.equal(await frame.getByRole("complementary", { name: "Panels" }).isVisible(), true);
  await frame.getByRole("button", { name: "Compact modelling toolbar" }).click();
  assert.equal(await frame.locator(".tool small").first().isVisible(), false);
  await frame.getByRole("button", { name: "Expand modelling toolbar" }).click();
  assert.equal(await frame.locator(".tool small").first().isVisible(), true);
  await embedded.evaluate((target) => {
    document.querySelector("#editor").contentWindow.postMessage({type:"scope.model.workspace.theme.v1",theme:"dark"}, target);
  }, editorOrigin);
  await frame.locator('html[data-theme="dark"]').waitFor({state:"attached"});
  await embedded.locator('body[data-ready="true"]').waitFor({state:"attached"});
  // Production-origin document channel: transfer a real native saved model,
  // verify its solid, capture it again, and reject a stale document binding.
  const request = async (action, fields = {}) => embedded.evaluate(async ({action, fields, editorOrigin}) => {
    const frame = document.querySelector("#editor");
    const requestId = crypto.randomUUID();
    const payload = {...fields};
    if (Array.isArray(payload.bytes)) payload.bytes = new Uint8Array(payload.bytes).buffer;
    return new Promise((resolve,reject)=>{
      const timer = setTimeout(()=>{window.removeEventListener("message",listen);reject(Error("document request timed out"));},20000);
      function listen(e){
        if(e.origin!==editorOrigin||e.source!==frame.contentWindow||e.data?.type!=="scope.model.documents.v1"||e.data.requestId!==requestId)return;
        clearTimeout(timer);window.removeEventListener("message",listen);
        const {bytes,...rest}=e.data;
        resolve({...rest,...(bytes?{bytes:[...new Uint8Array(bytes)]}:{})});
      }
      window.addEventListener("message",listen);
      frame.contentWindow.postMessage({type:"scope.model.documents.v1",requestId,action,...payload},editorOrigin,payload.bytes?[payload.bytes]:[]);
    });
  },{action,fields,editorOrigin});
  const initial = await request("status");
  assert.equal(initial.ok,true);
  const opened = await request("open",{name:"Test.shz",bytes:[...saved]});
  assert.equal(opened.ok,true);
  assert.notEqual(initial.documentId,opened.documentId);
  await frame.locator('main.vp[data-objects="1"][data-watertight="true"]').waitFor();
  assert.ok(Math.abs(Number(await frame.locator("main.vp").getAttribute("data-volume"))-0.001)<1e-8);
  const wrong = await request("capture",{documentId:initial.documentId});
  assert.equal(wrong.error,"DOCUMENT_CHANGED");
  const captured = await request("capture",{documentId:opened.documentId});
  assert.equal(captured.ok,true);
  assert.ok(captured.bytes.length>100);
  assert.deepEqual(captured.bytes.slice(0,4),[80,75,3,4]);
  const repeated=await request("capture",{documentId:opened.documentId,previousDigest:captured.digest});
  assert.equal(repeated.unchanged,true,"unchanged model should not create another recovery copy");
  const reopened=await request("open",{name:"Roundtrip.shz",bytes:captured.bytes});
  assert.equal(reopened.ok,true);
  await frame.locator('main.vp[data-objects="1"][data-watertight="true"]').waitFor();
  assert.notEqual(reopened.documentId,opened.documentId);
  // Explicitly create an edit before exercising the actual model history.
  await frame.getByRole("button", { name: "File", exact: true }).click();
  await frame.getByRole("menuitem", { name: /^New/ }).first().click();
  await frame.locator('main.vp[data-objects="0"][data-triangles="0"]').waitFor();
  await frame.getByRole("button", { name: "Rectangle", exact: true }).click();
  const floatingValue = frame.locator(".scope-tool-options #vcb");
  await floatingValue.waitFor();
  assert.equal(await frame.locator("#vcb").count(),1);
  await floatingValue.fill("200,100");
  await floatingValue.press("Enter");
  await frame.locator('main.vp[data-triangles="2"][data-can-undo="true"]').waitFor();
  await frame.getByRole("button", { name: "Undo", exact: true }).click();
  await frame.locator('main.vp[data-triangles="0"][data-can-redo="true"]').waitFor();
  await frame.getByRole("button", { name: "Redo", exact: true }).click();
  await frame.locator('main.vp[data-triangles="2"][data-can-undo="true"]').waitFor();
  const hashBeforeOrient = await frame.locator("main.vp").getAttribute("data-hash");
  await setCompass("bottom");
  await setCompass("persp");
  assert.equal(await frame.locator("main.vp").getAttribute("data-hash"),hashBeforeOrient);
  // Selection actions are genuinely context-sensitive and dispatch existing tools.
  // Top view + fit puts the interior of the existing rectangle well away from its edges.
  await frame.getByRole("button", { name: "Top", exact: true }).click();
  await frame.locator('main.vp[data-view="top"]').waitFor();
  await frame.getByRole("button", { name: "Fit model to view", exact: true }).click();
  await frame.getByRole("button", { name: "Select", exact: true }).click();
  const viewport = frame.locator("main.vp");
  const actions = frame.getByRole("group", {name:"Selection actions"});
  async function clickPart(kind, count = 1) {
    const point = await viewport.evaluate((el, kind) => {
      const h = window.__sawhorse;
      const parts = h.parts();
      const idx = parts.findIndex(p => p.kind === kind && (kind !== "face" || p.normal[2] > .99));
      const p = h.partScreenCenter(idx);
      if (!p) throw Error("no visible part: " + kind);
      return { x: p[0], y: p[1] };
    }, kind);
    await frame.locator("#cv").click({position:point, clickCount:count});
  }
  assert.equal(await actions.count(), 0);
  await clickPart("region");
  await frame.locator('.scope-selection-actions[data-selection-kind="region"]').waitFor();
  assert.equal(await actions.getByRole("button", {name:"Paint selection"}).count(), 0);
  await actions.getByRole("button", {name:"Push / Pull selection"}).click();
  await frame.locator('.tool[data-tool="pushpull"][aria-pressed="true"]').waitFor();
  await actions.waitFor({state:"detached"});
  await embedded.keyboard.type("50");
  await embedded.keyboard.press("Enter");
  await frame.locator('main.vp[data-objects="1"][data-watertight="true"]').waitFor();
  assert.ok(Math.abs(Number(await viewport.getAttribute("data-volume"))-0.001)<1e-8);
  await frame.getByRole("button", { name: "Select", exact: true }).click();
  await clickPart("face");
  await frame.locator('.scope-selection-actions[data-selection-kind="face"]').waitFor();
  assert.equal(await actions.getByRole("button", {name:"Paint selection"}).isVisible(), true);
  await actions.getByRole("button", {name:"Scale selection"}).click();
  await frame.locator('.tool[data-tool="scale"][aria-pressed="true"]').waitFor();
  await actions.waitFor({state:"detached"});
  await frame.getByRole("button", { name: "Select", exact: true }).click();
  await clickPart("face", 2);
  await frame.locator('.scope-selection-actions[data-selection-kind="object"]').waitFor();
  assert.match(await actions.textContent(), /XYZ:.*200.*100.*50/);
  assert.equal(await actions.getByRole("button", {name:"Push / Pull selection"}).count(), 0);
  await embedded.screenshot({path:"scope-smoke/selection-actions.png"});
  await actions.getByRole("button", {name:"Clear selection"}).click();
  await actions.waitFor({state:"detached"});
  await frame.locator('main.vp[data-selection="0"]').waitFor();
  // The secondary dock must exercise real tool state and the same value input.
  const dock = frame.locator(".scope-tool-options");
  const option = id => dock.locator(`[data-tool-option="${id}"]`);
  const choose = async id => {
    await frame.locator(`.tool[data-tool="${id}"]`).click();
    await frame.locator(`.scope-tool-options[data-active-tool="${id}"]`).waitFor();
  };
  const pressOption = async id => {
    await option(id).click();
    await dock.locator(`[data-tool-option="${id}"][aria-pressed="true"]`).waitFor();
  };
  await choose("rect");
  await pressOption("rotated");
  await pressOption("rect");
  await pressOption("axis-z");
  await option("axis-z").click();
  await dock.locator('[data-tool-option="axis-z"][aria-pressed="false"]').waitFor();
  await choose("circle");
  await pressOption("polygon");
  await pressOption("count-6");
  assert.equal(await dock.locator("#vcbName").textContent(), "Sides");
  await floatingValue.fill("8");
  await floatingValue.press("Enter");
  await dock.locator('[data-tool-option="count-8"][aria-pressed="true"]').waitFor();
  await embedded.screenshot({path:"scope-smoke/tool-options.png"});
  await choose("arc");
  await pressOption("arc3");
  await choose("move");
  await pressOption("copy");
  assert.equal(await option("axis-x").isDisabled(),true);
  await dock.locator("summary").click();
  assert.equal(await option("array").isDisabled(),true);
  await choose("rotate");
  await pressOption("axis-z");
  await pressOption("copy");
  await choose("scale");
  await pressOption("uniform");
  await pressOption("centre");
  await choose("section");
  await pressOption("reverse");
  await pressOption("axis-z");
  await choose("erase");
  await pressOption("hide");
  await pressOption("restore");
  await pressOption("erase");
  await choose("paint");
  await pressOption("sample");
  await pressOption("face");
  await choose("orbit");
  await option("fit").click();
  await option("pan").click();
  await frame.locator('.scope-tool-options[data-active-tool="pan"]').waitFor();
  await choose("select");
  // Re-click every active rail tool to return to Select and remove its options.
  const rail = frame.locator(".scope-adaptive-rail");
  const panel = frame.getByRole("complementary", { name: "Panels" });
  for (const id of ["erase","line","rect","circle","arc","pushpull","move","rotate","scale","offset","follow","tape","dim","paint","section","orbit","pan"]) {
    await choose(id);
    if (id === "paint") {
      await panel.waitFor();
      await frame.locator('#tab-materials[aria-selected="true"]').waitFor();
    }
    await rail.locator(`.tool[data-tool="${id}"]`).click();
    await rail.locator('.tool[data-tool="select"][aria-pressed="true"]').waitFor();
    await dock.locator('[data-tool-option]').first().waitFor({state:"detached"});
    if (id === "paint") await panel.waitFor({state:"hidden"});
  }
  // Paint must reopen the Materials pane even with a previously chosen swatch.
  await choose("paint");
  await panel.waitFor();
  await frame.locator('#tab-materials[aria-selected="true"]').waitFor();
  const swatches = frame.getByRole("listbox", {name:"Material library"});
  await swatches.getByRole("option").first().click();
  await rail.locator('.tool[data-tool="paint"]').click();
  await rail.locator('.tool[data-tool="select"][aria-pressed="true"]').waitFor();
  await panel.waitFor({state:"hidden"});
  await choose("paint");
  await panel.waitFor();
  await frame.locator('#tab-materials[aria-selected="true"]').waitFor();
  // If the user manually changes the right-hand panel, don't close unrelated properties.
  await frame.locator("#tab-outliner").click();
  await frame.locator('#tab-outliner[aria-selected="true"]').waitFor();
  await rail.locator('.tool[data-tool="paint"]').click();
  await rail.locator('.tool[data-tool="select"][aria-pressed="true"]').waitFor();
  assert.equal(await panel.isVisible(),true);
  // Keyboard repeat remains a variant shortcut rather than a button toggle.
  await embedded.keyboard.press("r");
  await frame.locator('.scope-tool-options[data-active-tool="rect"]').waitFor();
  await embedded.keyboard.press("r");
  await dock.locator('[data-tool-option="rotated"][aria-pressed="true"]').waitFor();
  await embedded.keyboard.press("Space");
  await rail.locator('.tool[data-tool="select"][aria-pressed="true"]').waitFor();
  assert.equal(await frame.locator("#vcb").count(),1);
  assert.deepEqual(embeddedErrors, []);
  await embedded.screenshot({path:"scope-smoke/embedded-dark.png"});
  await embeddedContext.close();
  assert.deepEqual(errors, []);
  assert.deepEqual(foreignRequests, []);
  console.log("Scope smoke passed: brand, metric default, startup perspective, WASM, closed solid, native save/open, local-only network, dark appearance.");
} finally {
  await browser?.close();
  await server.close();
}
