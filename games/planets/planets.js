(function () {
  const worlds = { selene: "Проксима Центавра b", arcadia: "TRAPPIST-1 e" };
  const land = {
    zenith: { name: "Медное плато", world: "selene", kind: "Обсерватория", lat: 21, lon: 12,
      description: "Рыжее нагорье с плоскими скалами и открытым горизонтом. С края плато видно, как звезда садится за сухие каньоны." },
    crater: { name: "Долина теней", world: "selene", kind: "Геологическая станция", lat: -20, lon: 149,
      description: "Глубокая долина между стенами чёрного базальта. На дне прохладно, а в трещинах породы поблёскивают медные прожилки." },
    aurora: { name: "Бухта Авроры", world: "arcadia", kind: "Орбитальная пристань", lat: 12, lon: 73,
      description: "Тихая бухта с тёмной водой и галечным берегом. Ночью над водой вспыхивает полярное сияние." },
  };
  const radians = Math.PI / 180;
  function placePins(surface, pins, frame, rotation) {
    const sphere = surface.getBoundingClientRect(), box = frame.getBoundingClientRect();
    for (const pin of pins) {
      const parcel = land[pin.dataset.id];
      const angle = (parcel.lon - rotation) * radians, latitude = parcel.lat * radians;
      const x = Math.cos(latitude) * Math.sin(angle);
      const y = Math.sin(latitude), z = Math.cos(latitude) * Math.cos(angle);
      pin.hidden = z * .978 + y * .208 <= .24;
      if (pin.hidden) continue;
      pin.style.left = sphere.left - box.left + sphere.width * (.5 + x / 2) + "px";
      pin.style.top = sphere.top - box.top + sphere.height * (.5 - (y * .978 - z * .208) / 2) + "px";
    }
  }
  const titles = { open: "Идёт стройка", owned: "Участок построен" };
  const number = new Intl.NumberFormat("ru-RU");
  const percent = new Intl.NumberFormat("ru-RU", { style: "percent", maximumFractionDigits: 2 });
  const fmt = (n) => number.format(n);
  const millions = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
  const compact = (n) => n >= 1e6 ? millions.format(Math.floor(n / 1e4) / 100) + " млн" : fmt(n);

  window.createPlanets = function ({ call, el, sheet }) {
    const root = document.getElementById("planets");
    const find = (id) => root.querySelector("#" + id);
    let state, world = "", active = "", loading = false, paymentPending = false, globesReady = false;
    const retries = new Map();
    const details = new Map();
    const profiles = new Map();
    const globes = new Map();
    const idleBeforeRotation = 10_000;
    let resumeRotationTimer;
    const element = (tag, name, text) => el(tag, name, text);
    function button(text, cls, action) {
      const b = element("button", cls, text);
      b.type = "button";
      b.onclick = action;
      return b;
    }
    function notice(text) {
      find("orbit-message").textContent = text;
      find("orbit-message").hidden = !text;
    }
    function renderProfile(box, ref) {
      const content = element("div", "orbit-profile-plots");
      const status = element("p", "sub", "Загружаем участки…");
      content.append(status);
      box.append(content);
      const key = ref || "self";
      let entry = profiles.get(key);
      if (!entry || entry.until <= Date.now()) {
        const result = call("/api/planets/holdings", ref ? { ref } : {}).then((r) => {
          if (r.error) throw new Error(r.error);
          return r.placements;
        });
        entry = { until: Date.now() + 30_000, result };
        profiles.set(key, entry);
      }
      entry.result.then((placements) => {
        if (!content.isConnected) return;
        if (!placements.length) {
          status.textContent = "Пока нет владений и мест в тройке вкладчиков.";
          return;
        }
        const groups = new Map();
        for (const item of placements) {
          const parcel = land[item.id];
          if (!parcel) continue;
          if (!groups.has(parcel.world)) groups.set(parcel.world, []);
          groups.get(parcel.world).push(item);
        }
        content.replaceChildren();
        for (const [planet, items] of groups) {
          const group = element("section", "orbit-profile-planet");
          group.dataset.world = planet;
          group.append(element("h3", "", worlds[planet]));
          const art = element("div", "orbit-profile-map");
          const surface = element("canvas", "orbit-profile-globe orbit-sphere");
          surface.dataset.world = planet;
          surface.setAttribute("aria-hidden", "true");
          art.append(surface);
          const pins = [];
          let globe;
          const list = element("ul", "orbit-profile-legend");
          for (const item of items) {
            const pin = element("span", item.owned ? "orbit-profile-pin orbit-owned" : "orbit-profile-pin",
              item.owned ? "◆" : String(item.rank));
            pin.dataset.id = item.id;
            pin.setAttribute("aria-hidden", "true");
            pins.push(pin);
            art.append(pin);
            const row = element("li");
            const role = item.owned ? "Владелец" : "№ " + item.rank + " среди вкладчиков";
            const marker = element("span", item.owned ? "orbit-profile-key orbit-owned" : "orbit-profile-key",
              item.owned ? "◆" : String(item.rank));
            marker.setAttribute("aria-hidden", "true");
            const note = role + (item.completed ? "" : " · стройка идёт");
            const label = element("span", "orbit-profile-land");
            label.append(element("b", "", land[item.id].name), element("small", "", note));
            const locate = button("", "orbit-profile-locate", () => globe?.setRotation(land[item.id].lon));
            locate.append(marker, label);
            row.append(locate);
            list.append(row);
          }
          group.append(art, list);
          content.append(group);
          globe = window.drawPlanetGlobe(surface, {
            animate: false, onDraw: (rotation) => placePins(surface, pins, art, rotation),
          });
          globe.setRotation(land[items[0].id].lon);
        }
      }).catch((err) => {
        if (profiles.get(key) === entry) profiles.delete(key);
        status.textContent = err.message;
      });
    }
    function loadDetails(plot) {
      const entry = {};
      details.set(plot.id, entry);
      call("/api/planets/builders", { id: plot.id }).then((result) => {
        if (result.error) throw new Error(result.error);
        entry.data = result;
      }).catch((err) => { entry.error = err.message; }).finally(() => {
        if (active === plot.id && details.get(plot.id) === entry) render();
      });
      return entry;
    }
    function contributorList(builders, budget, showMayor) {
      const list = element("ol", "orbit-builders");
      for (const builder of builders) {
        const share = builder.total / budget;
        const shareLabel = share > 0 && share < .0001 ? "меньше 0,01%" : percent.format(share);
        const podium = builder.rank <= 3;
        const row = element("li", "orbit-builder-head" + (podium ? " orbit-builder-top" : ""));
        const square = element("span", "orbit-builder-color");
        square.style.backgroundColor = builder.color;
        square.setAttribute("aria-hidden", "true");
        const name = element("span", "orbit-builder-name", builder.name);
        if (podium || builder.owner) {
          const badges = element("span", "orbit-builder-badges");
          if (podium) badges.append(element("small", "orbit-builder-rank", "№ " + builder.rank));
          if (builder.owner) badges.append(element("small", "orbit-builder-owner", showMayor ? "Мэр" : "Владелец"));
          name.append(badges);
        }
        const amount = element("span", "orbit-builder-amount");
        amount.append(element("b", "", fmt(builder.total) + " ✦"), element("small", "", shareLabel));
        row.append(square, name, amount);
        list.append(row);
      }
      return list;
    }
    function maxContribution(plot) {
      return Math.max(0, Math.floor(Math.min(plot.budget - plot.funded, state.dust, state.dailyRemaining)));
    }
    function contribution(plot) {
      const maximum = maxContribution(plot);
      if (!maximum) return;
      sheet((sh, close) => {
        sh.classList.add("orbit-sheet");
        sh.append(element("h3", "", "Взнос в стройку"));
        sh.append(element("p", "sub", "Пыль пойдёт в строительство. Участок получит крупнейший вкладчик."));
        const form = element("form", "orbit-form");
        const label = element("label", "", "Сумма в звёздной пыли");
        const input = element("input", "orbit-input");
        input.id = "orbit-amount";
        input.type = "text";
        input.inputMode = "numeric";
        input.autocomplete = "off";
        label.htmlFor = input.id;
        const error = element("div", "orbit-error");
        error.setAttribute("role", "status");
        const submit = element("button", "btn", "Вложить");
        submit.type = "submit";
        function available() {
          const latest = state.plots.find((p) => p.id === plot.id);
          const latestDetail = details.get(plot.id)?.data;
          return latest?.status === "open" && !latestDetail?.completed ?
            maxContribution({ ...latest, funded: latestDetail?.funded ?? latest.funded }) : 0;
        }
        const all = button("Вложить всё", "btn ghost", () => pay(available()));
        const limit = element("small", "sub", "Доступно для взноса " + fmt(available()) + " ✦");
        const buttons = element("div", "orbit-payment-buttons");
        buttons.append(submit, all);
        form.append(label, input, limit, error, buttons);
        sh.append(form);
        form.onsubmit = (event) => {
          event.preventDefault();
          const raw = input.value.replace(/\s/g, "");
          pay(/^\d+$/.test(raw) ? Number(raw) : NaN);
        };
        async function pay(amount) {
          if (paymentPending) return;
          const ceiling = available();
          if (!ceiling || !Number.isSafeInteger(amount) || amount < 1 || amount > ceiling) {
            error.textContent = ceiling ? "Введи сумму от 1 до " + fmt(ceiling) + "." : "Сейчас внести пыль не получится.";
            return;
          }
          paymentPending = submit.disabled = input.disabled = all.disabled = true;
          error.textContent = "";
          const key = plot.id + ":" + amount;
          const request = retries.get(key) || { id: plot.id, amount, nonce: crypto.randomUUID() };
          retries.set(key, request);
          try {
            const r = await call("/api/planets/contribute", request);
            retries.delete(key);
            if (r.contributed) profiles.clear();
            if (r.detail?.builders) details.set(plot.id, { data: r.detail });
            else details.delete(plot.id);
            if (r.plots) { state = r; render(); }
            if (r.error) {
              limit.textContent = "Доступно для взноса " + fmt(available()) + " ✦";
              error.textContent = r.error;
              return;
            }
            close();
            notice("Внесено " + fmt(r.contributed) + " ✦" + (r.plots.find((p) => p.id === plot.id)?.status === "owned" ? " · стройка завершена" : ""));
          } catch (err) {
            error.textContent = err.message;
          } finally {
            paymentPending = submit.disabled = input.disabled = all.disabled = false;
          }
        }
      });
    }
    function renderInvestments() {
      const section = find("orbit-investments");
      section.hidden = Boolean(world) || !state;
      if (section.hidden) return;

      const list = find("orbit-investments-list");
      const rows = state.plots.filter((plot) => plot.mine > 0 && land[plot.id]).map((plot) => {
        const parcel = land[plot.id];
        const row = element("li");
        const location = element("div");
        location.append(element("strong", "", parcel.name), element("span", "", worlds[parcel.world]));
        row.append(location, element("b", "orbit-investment-amount", fmt(plot.mine) + " ✦"));
        return row;
      });
      list.replaceChildren(...rows);
      list.hidden = rows.length === 0;
      find("orbit-investments-empty").hidden = rows.length > 0;
    }
    function copperPlateauNotice(info, mayor) {
      const announcement = element("section", "orbit-construction");
      announcement.append(
        element("h3", "", "Начинаем строительство!"),
        element("p", "", "Спасибо, что вложились в строительство участка «" + info.name +
          "» на планете " + worlds[info.world] + ". Благодаря вашим вкладам мы начинаем работы.")
      );
      if (mayor) {
        announcement.append(element("p", "orbit-mayor", mayor.name +
          ", спасибо за вклад! Ты закрепляешься за участком как мэр."));
      }
      announcement.append(
        element("p", "", "Вы сможете владеть отелями, ресурсами, заводами и богатствами на этом участке соразмерно своей доле вклада."),
        element("p", "", "Мы продолжаем строительство и обязательно сообщим вам о завершении работ."),
        element("strong", "orbit-pledge", "Ваши вклады никуда не ПРОПАДУТ!"),
        element("small", "orbit-fine-print", "Продавец участка «Медное плато» не несёт ответственности за внесённые вклады и не гарантирует их сохранность при внештатной ситуации или невозможности закончить стройку.")
      );
      return announcement;
    }
    function render() {
      const panel = find("orbit-deed");
      panel.replaceChildren();
      panel.hidden = true;
      renderInvestments();
      if (!state) return;
      find("orbit-wallet").textContent = "✦ " + compact(state.dust);
      find("orbit-wallet").title = fmt(state.dust) + " звёздной пыли";
      const own = state.plots.filter((p) => p.owned);
      find("orbit-own").textContent = "Владения · " + own.length;
      const current = state.plots.find((p) => p.id === active);
      if (!current || land[current.id]?.world !== world) return;
      const entry = details.get(current.id) || loadDetails(current);
      const breakdown = entry?.data;
      const plot = breakdown ? {
        ...current, funded: breakdown.funded, status: breakdown.completed ? "owned" : current.status,
      } : current;
      panel.hidden = false;
      panel.dataset.id = active;
      const info = land[active];
      const constructing = plot.id === "zenith" && plot.status === "owned";
      const meta = element("div", "orbit-meta");
      meta.append(element("span", "", worlds[info.world] + " · " + info.kind), element("span", "orbit-state", constructing ? "Начинаем стройку" : plot.owned ? "Твой участок" : titles[plot.status]));
      const progress = element("div", "orbit-meter");
      progress.setAttribute("role", "progressbar");
      progress.setAttribute("aria-label", "Собрано на стройку");
      progress.setAttribute("aria-valuemin", "0");
      progress.setAttribute("aria-valuemax", String(plot.budget));
      progress.setAttribute("aria-valuenow", String(plot.funded));
      if (breakdown) {
        for (const builder of breakdown.builders) {
          const segment = element("span", "orbit-segment");
          segment.style.width = builder.total * 100 / plot.budget + "%";
          segment.style.backgroundColor = builder.color;
          segment.title = builder.name + " · " + fmt(builder.total) + " ✦";
          progress.append(segment);
        }
      } else {
        const bar = element("span");
        bar.style.width = plot.funded * 100 / plot.budget + "%";
        progress.append(bar);
      }
      const totals = element("div", "orbit-totals");
      totals.append(element("span", "", compact(plot.funded) + " / " + compact(plot.budget) + " ✦"), element("span", "", "Твой вклад " + compact(plot.mine)));
      panel.append(meta, element("h2", "", info.name), element("p", "orbit-terrain", info.description));
      const actions = element("div", "orbit-actions");
      if (plot.status === "open") {
        const pay = button("Вложить", "orbit-primary", () => contribution(plot));
        pay.disabled = !maxContribution(plot);
        actions.append(pay);
        panel.append(element("p", "", state.dailyRemaining ?
          "Сегодня можно вложить ещё " + fmt(state.dailyRemaining) + " из " + compact(state.dailyLimit) + " ✦." :
          "Дневной лимит взносов исчерпан."));
        if (state.dailyRemaining && !state.dust) panel.append(element("p", "", "Звёздную пыль можно заработать на Лунной ферме."));
      }
      if (actions.childNodes.length) panel.append(actions);
      panel.append(progress, totals);
      if (constructing) panel.append(copperPlateauNotice(info, breakdown?.builders.find((builder) => builder.owner)));
      if (entry) {
        const section = element("section", "orbit-contributors");
        section.append(element("h3", "", "Вкладчики"));
        if (breakdown?.builders.length) section.append(contributorList(breakdown.builders, plot.budget, constructing));
        else if (breakdown) section.append(element("p", "", "Взносов пока нет."));
        else if (entry.error) {
          section.append(element("p", "", entry.error),
            button("Обновить вклады", "orbit-secondary", () => { loadDetails(plot); render(); }));
        } else section.append(element("p", "", "Загружаем вклады…"));
        panel.append(section);
      }
    }
    async function open() {
      if (!globesReady) {
        for (const surface of root.querySelectorAll("canvas[data-world]")) {
          const planet = surface.dataset.world;
          globes.set(planet, window.drawPlanetGlobe(surface, {
            onDraw(rotation) {
              if (planet !== world) return;
              placePins(surface, siteButtons.filter((site) => land[site.dataset.id].world === world), sites, rotation);
            },
          }));
        }
        globesReady = true;
      }
      if (loading) return;
      loading = find("orbit-refresh").disabled = true;
      notice(state ? "" : "Загружаем карту…");
      try {
        const r = await call("/api/planets");
        if (r.error) { notice(r.error); return; }
        state = r;
        details.clear();
        render();
        notice("");
      } catch (err) {
        notice(err.message);
      } finally { loading = find("orbit-refresh").disabled = false; }
    }
    find("orbit-refresh").onclick = open;
    find("orbit-own").onclick = () => {
      if (!state) return;
      sheet((sh) => {
        sh.classList.add("orbit-sheet");
        sh.append(element("h3", "", "Мои участки"));
        renderProfile(sh);
      });
    };
    const planetButtons = Array.from(root.querySelectorAll(".orbit-planet"));
    const sites = find("orbit-sites");
    const siteButtons = Object.entries(land).map(([id, info]) => {
      const btn = button(info.name, "orbit-site", () => {
        if (world !== info.world) return;
        active = id;
        for (const site of siteButtons) site.setAttribute("aria-pressed", String(site.dataset.id === active));
        render();
      });
      btn.dataset.id = id;
      btn.setAttribute("aria-pressed", "false");
      sites.append(btn);
      return btn;
    });
    function enter() {
      selectWorld("", false);
      planetButtons[0]?.focus({ preventScroll: true });
      open();
    }

    function selectWorld(next, moveFocus) {
      clearTimeout(resumeRotationTimer);
      const previous = world;
      world = next;
      active = "";
      find("orbit-map").dataset.world = world;
      find("orbit-intro").textContent = world ? worlds[world] + " · проведи пальцем по планете, чтобы найти участки." : "Выбери планету на карте.";
      find("orbit-exit").textContent = world ? "← К планетам" : "← Гильдия";
      for (const planet of planetButtons) {
        const selected = world === planet.dataset.planet;
        planet.hidden = Boolean(world && !selected);
        planet.classList.toggle("orbit-planet-focused", selected);
        planet.setAttribute("aria-expanded", String(selected));
        planet.tabIndex = selected ? -1 : 0;
        if (selected) planet.setAttribute("aria-hidden", "true");
        else planet.removeAttribute("aria-hidden");
      }
      for (const site of siteButtons) {
        site.hidden = true;
        site.setAttribute("aria-pressed", "false");
      }
      sites.hidden = !world;
      find("orbit-turn").hidden = !world;
      for (const [planet, globe] of globes) {
        globe.setAutomatic(!world || planet === world);
        if (planet === world) globe.setRotation(land[Object.keys(land).find((id) => land[id].world === world)].lon + 25);
      }
      render();
      if (moveFocus) {
        const target = world ? find("orbit-left") :
          planetButtons.find((planet) => planet.dataset.planet === previous);
        target?.focus({ preventScroll: true });
      }
    }
    function stopAutoRotation(planet) {
      clearTimeout(resumeRotationTimer);
      globes.get(planet)?.setAutomatic(false);
    }
    function scheduleAutoRotation(planet) {
      clearTimeout(resumeRotationTimer);
      resumeRotationTimer = setTimeout(() => {
        if (world === planet) globes.get(planet)?.setAutomatic(true);
      }, idleBeforeRotation);
    }
    function turnWithButton(delta) {
      if (!world) return;
      stopAutoRotation(world);
      globes.get(world)?.rotateBy(delta);
      scheduleAutoRotation(world);
    }
    find("orbit-left").onclick = () => turnWithButton(45);
    find("orbit-right").onclick = () => turnWithButton(-45);
    for (const planet of planetButtons) {
      planet.querySelector("span").textContent = worlds[planet.dataset.planet];
      planet.onclick = () => { if (!world) selectWorld(planet.dataset.planet, true); };
      const id = planet.dataset.planet;
      let pointer, lastX, dragging = false;
      planet.onpointerdown = (event) => {
        if (id !== world || !event.isPrimary || event.button !== 0) return;
        pointer = event.pointerId;
        lastX = event.clientX;
        dragging = false;
        planet.setPointerCapture(pointer);
      };
      planet.onpointermove = (event) => {
        if (id !== world || pointer == null || event.pointerId !== pointer) return;
        const dx = event.clientX - lastX;
        if (!dragging) {
          if (Math.abs(dx) < 4) return;
          dragging = true;
          stopAutoRotation(id);
        }
        lastX = event.clientX;
        globes.get(id)?.rotateBy(-dx * 180 / planet.clientWidth);
      };
      planet.onlostpointercapture = () => {
        if (dragging && world === id) scheduleAutoRotation(id);
        pointer = undefined;
        dragging = false;
      };
    }
    return {
      enter, renderProfile,
      back() {
        if (!world) return false;
        selectWorld("", true);
        return true;
      },
    };

  };
})();
