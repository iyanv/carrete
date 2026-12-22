import { chromium } from 'playwright-core';
import path from 'node:path';
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.goto('file:///' + path.resolve('scripts/og/og.html').replace(/\\/g, '/')); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500);
await p.screenshot({ path: 'public/og-carrete.jpg', type: 'jpeg', quality: 87 }); await b.close();
