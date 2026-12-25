import {expect,test} from "@playwright/test";
const viewports=[["small phone",320,740],["Android phone",390,844],["phone landscape",844,390],["tablet portrait",768,1024],["small laptop",1024,768],["desktop",1366,768],["wide desktop",1920,1080]] as const;
for(const [name,width,height] of viewports)test("responsive layout: "+name,async({page})=>{
 await page.setViewportSize({width,height});await page.goto("/");await expect(page.locator("#root")).toBeVisible();await page.waitForTimeout(200);
 const m=await page.evaluate(()=>({viewport:document.documentElement.clientWidth,document:document.documentElement.scrollWidth,root:document.querySelector("#root")?.getBoundingClientRect().width||0,mode:document.documentElement.dataset.vyLayout}));
 expect(m.document,"horizontal overflow at "+name).toBeLessThanOrEqual(m.viewport+2);expect(m.root).toBeGreaterThan(0);expect(m.mode).toBeTruthy();
});