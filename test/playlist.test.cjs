const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const script = path.join(__dirname, '..', 'soundcloud-playlist.user.js');
const tracks = [
  { id: 1, permalink_url: 'https://soundcloud.com/fixture/one', playback_count: 1000, likes_count: 49, duration: 4500000 },
  { id: 2, permalink_url: 'https://soundcloud.com/fixture/two', playback_count: 1001, likes_count: 5, duration: 179500 },
  { id: 3, permalink_url: 'https://soundcloud.com/fixture/three', playback_count: 999, likes_count: 100 },
  { id: 4, permalink_url: 'https://soundcloud.com/fixture/four', playback_count: 1001, likes_count: 5, duration: 179500 },
  { id: 5, permalink_url: 'https://soundcloud.com/fixture/five', duration: 179999 },
];

test('visible native-state hearts, lazy full sorting, exact counts and durations, stable ties and playlist navigation', async () => {
  assert.ok(fs.existsSync(script), 'userscript exists');
  const launchOptions = { headless: true, chromiumSandbox: true };
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE) {
    launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  }
  const browser = await chromium.launch(launchOptions);
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript({ path: script });
    await page.route('https://api-v2.soundcloud.com/tracks?*', route => route.fulfill({
      json: tracks.slice(2), headers: { 'access-control-allow-origin': '*' },
    }));
    await page.route('https://soundcloud.com/fixture/sets/test', route => route.fulfill({
      contentType: 'text/html',
      body: `<!DOCTYPE html><style>
        .trackList__item{height:60px;list-style:none}
        .trackItem__content{display:inline-block}
        .trackItem__actions{display:none}
        .loading{height:50px}
      </style><main style="padding-top:650px">
      <div class="listenDetails__trackList"><div class="trackList"><ul class="trackList__list"></ul><div class="loading">Loading</div></div></div></main>
      <script>
      const tracks = ${JSON.stringify(tracks)};
      window.__sc_hydration = [{hydratable:'playlist',data:{kind:'playlist',permalink_url:location.href,track_count:5,tracks:tracks.slice(0,2)}}];
      function add(row, liked) {
        const li = document.createElement('li');
        li.className = 'trackList__item';
        li.innerHTML = '<div class="trackItem"><div class="trackItem__numberWrapper"></div><div class="trackItem__content"><a class="trackItem__username" href="/fixture">Fixture</a> · <a class="trackItem__trackTitle" href="' + row.permalink_url + '">' + row.id + '</a></div><div class="trackItem__additional"><span class="trackItem__playCount">1K</span><div class="trackItem__actions"><button class="sc-button-like' + (liked ? ' sc-button-selected' : '') + '" aria-label="' + (liked ? 'Unlike' : 'Like') + '">Heart</button></div></div></div>';
        li.querySelector('button').addEventListener('click', e => {
          const selected = e.target.classList.toggle('sc-button-selected');
          e.target.setAttribute('aria-label', selected ? 'Unlike' : 'Like');
        });
        document.querySelector('.trackList__list').append(li);
      }
      add(tracks[0], true); add(tracks[1], false);
      let requested = false;
      window.addEventListener('scroll', () => {
        const loader = document.querySelector('.loading');
        if (!loader || requested || loader.getBoundingClientRect().top > innerHeight) return;
        requested = true;
        const xhr = new XMLHttpRequest();
        xhr.open('GET','https://api-v2.soundcloud.com/tracks?ids=3,4,5');
        xhr.onload = () => {
          JSON.parse(xhr.responseText).forEach(row => add(row, false));
          loader.remove();
        };
        xhr.send();
      });
      window.replacePlaylist = () => {
        history.pushState({}, '', '/fixture/sets/other');
        document.querySelector('.listenDetails__trackList').innerHTML = '<div class="trackList"><ul class="trackList__list"></ul></div>';
        add(tracks[2], false); add(tracks[0], true);
      };
      </script>`,
    }));
    await page.goto('https://soundcloud.com/fixture/sets/test');
    const original = page.getByRole('button', { name: 'Original order' });
    const plays = page.getByRole('button', { name: 'Most played' });
    const likes = page.getByRole('button', { name: 'Most liked' });
    await original.waitFor({ timeout: 3000 });
    assert.equal(await original.getAttribute('aria-pressed'), 'true');
    assert.equal(await plays.getAttribute('aria-pressed'), 'false');
    const hearts = page.locator('.sg-sc-heart');
    assert.equal(await hearts.count(), 2);
    assert.equal(await hearts.first().getAttribute('aria-pressed'), 'true');
    assert.equal(await hearts.nth(1).getAttribute('aria-pressed'), 'false');
    assert.ok(await hearts.first().isVisible());
    assert.equal(await hearts.first().evaluate(el => getComputedStyle(el).color), 'rgb(230, 56, 72)');
    assert.equal(await hearts.nth(1).evaluate(el => getComputedStyle(el).color), 'rgb(139, 139, 139)');
    await hearts.nth(1).click();
    await page.waitForFunction(() => document.querySelectorAll('.sg-sc-heart')[1].getAttribute('aria-pressed') === 'true');
    const order = () => page.locator('.trackList__item').evaluateAll(rows => rows
      .map(row => ({ title: row.querySelector('.trackItem__trackTitle').textContent, y: row.getBoundingClientRect().top }))
      .sort((a, b) => a.y - b.y).map(row => row.title));
    const duration = page.getByRole('button', { name: /^Duration/ });
    await duration.click({ timeout: 3000 });
    await page.waitForFunction(() => document.querySelectorAll('.trackList__item').length === 5 &&
      document.querySelector('.trackList__list').dataset.sgScSort === 'duration');
    assert.deepEqual(await order(), ['1', '5', '2', '4', '3']);
    assert.equal(await duration.getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await page.locator('.sg-sc-count').allTextContents(), ['1:15:00', '2:59', '— duration', '2:59', '2:59']);
    assert.match(await page.locator('.sg-sc-sort [role=status]').textContent(), /5 tracks · 1 duration unavailable/);
    await duration.click();
    await page.waitForFunction(() => document.querySelector('.sg-sc-sort button[aria-pressed=true]').textContent === 'Duration ↑');
    assert.deepEqual(await order(), ['2', '4', '5', '1', '3']);
    await plays.click();
    await page.waitForFunction(() => document.querySelectorAll('.trackList__item').length === 5 &&
      document.querySelector('.trackList__list').dataset.sgScSort === 'plays');
    assert.deepEqual(await order(), ['2', '4', '1', '3', '5']);
    assert.equal(await plays.getAttribute('aria-pressed'), 'true');
    assert.equal(await original.getAttribute('aria-pressed'), 'false');
    await page.waitForFunction(() => document.querySelectorAll('.sg-sc-heart').length === 5);
    assert.equal(await hearts.count(), 5);
    await likes.click();
    await page.waitForFunction(() => document.querySelector('.trackList__list').dataset.sgScSort === 'likes');
    assert.deepEqual(await order(), ['3', '1', '2', '4', '5']);
    await original.click();
    await page.waitForFunction(() => !document.querySelector('.trackList__list').dataset.sgScSort);
    assert.deepEqual(await order(), ['1', '2', '3', '4', '5']);
    await page.evaluate(() => window.replacePlaylist());
    await page.waitForFunction(() => document.querySelectorAll('.sg-sc-heart').length === 2 && document.querySelector('.sg-sc-sort button[aria-pressed=true]')?.textContent === 'Original order');
    assert.deepEqual(await order(), ['3', '1']);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
