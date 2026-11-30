(() => {
  "use strict";

  const config = window.SITE_CONFIG || {};
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const saveData = navigator.connection?.saveData;
  const select = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];

  const opening = select("#opening");
  if (opening?.showModal && !motion.matches && !saveData && (!location.hash || location.hash === "#top")) {
    const key = "ba-opening-v1";
    let alreadyPlayed = false;
    try { alreadyPlayed = sessionStorage.getItem(key) === "seen"; } catch { /* optional storage */ }

    if (!alreadyPlayed) {
      const film = opening.querySelector("video");
      const finish = () => opening.close();
      opening.showModal();
      try { sessionStorage.setItem(key, "seen"); } catch { /* optional storage */ }

      const timer = setTimeout(() => {
        opening.classList.add("is-leaving");
        setTimeout(finish, 330);
      }, 2450);
      opening.querySelector("button").addEventListener("click", finish);
      opening.addEventListener("close", () => {
        clearTimeout(timer);
        film.pause();
        film.removeAttribute("src");
        film.load();
      }, { once: true });
      motion.addEventListener("change", finish, { once: true });
      film.src = "media/intro.mp4";
      film.play().catch(() => {});
    }
  }

  function webUrl(value) {
    try {
      const url = new URL(value);
      return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
    } catch {
      return "";
    }
  }

  function bindLink(link, value) {
    const url = webUrl(value);
    if (!link || !url) return false;
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.hidden = false;
    return true;
  }

  if (typeof config.version === "string" && /^\d+(\.\d+)+$/.test(config.version)) {
    all("[data-version]").forEach(label => { label.textContent = config.version; });
  }

  const archive = bindLink(select("#download-link"), config.downloadUrl);
  const mirror = bindLink(select("#mirror-link"), config.mirrorUrl);
  const checksum = typeof config.sha256 === "string" && /^[a-f0-9]{64}$/i.test(config.sha256) ? config.sha256 : "";
  if (archive || mirror) {
    select("#download-status").hidden = true;
    if (config.archiveSize) select("#download-meta").textContent += " · " + config.archiveSize;
    if (checksum) {
      select("#sha").textContent = checksum;
      select("#archive-details").hidden = false;
    }
  }

  all("[data-url]").forEach(link => bindLink(link, config[link.dataset.url]));
  const community = select("#community");
  if (community && community.querySelector("a[href]")) {
    community.hidden = false;
    select('.nav a[href="#community"]').hidden = false;
  }

  const email = typeof config.contactEmail === "string" ? config.contactEmail.trim() : "";
  const recipient = /^[^\s@?%#]+@[^\s@?%#]+\.[^\s@?%#]+$/.test(email)
    ? "mailto:" + encodeURIComponent(email).replace("%40", "@")
    : "";
  if (recipient) {
    all("[data-contact]").forEach(contact => {
      contact.textContent = email;
      contact.href = recipient;
    });
    const policyContact = select("#policy-contact");
    if (policyContact) policyContact.hidden = false;
  }

  const cues = {
    navigate: { path: "media/navigate.wav", volume: .22 },
    select: { path: "media/select.wav", volume: .28 },
    notice: { path: "media/notice.wav", volume: .25 },
    launch: { path: "media/launch.wav", volume: .18 }
  };
  const clips = {};
  const sound = select(".sound");
  let currentClip;
  let soundEnabled = false;
  try { soundEnabled = localStorage.getItem("ba-sound") === "on"; } catch { /* optional storage */ }

  function playCue(name) {
    if (!soundEnabled || !cues[name]) return;
    const cue = cues[name];
    currentClip?.pause();
    const clip = clips[name] ||= new Audio(cue.path);
    clip.volume = cue.volume;
    clip.currentTime = 0;
    currentClip = clip;
    clip.play().catch(() => {});
  }

  function renderSound() {
    sound.setAttribute("aria-pressed", String(soundEnabled));
    sound.title = soundEnabled ? "Выключить звук интерфейса" : "Включить звук интерфейса";
  }
  if (sound) {
    renderSound();
    sound.hidden = false;
    sound.addEventListener("click", () => {
      soundEnabled = !soundEnabled;
      try { localStorage.setItem("ba-sound", soundEnabled ? "on" : "off"); } catch { /* optional storage */ }
      renderSound();
      if (soundEnabled) playCue("notice");
      else currentClip?.pause();
    });
  }
  document.addEventListener("click", event => {
    const control = event.target.closest("a[href], summary");
    if (control && !control.matches(".skip, [data-contact]")) {
      playCue(control.dataset.sound || (control.matches("summary") ? "select" : "navigate"));
    }
  });

  let toastTimer;
  function notify(message) {
    const toast = select(".toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove("is-visible");
      toast.textContent = "";
    }, 2850);
  }

  async function copyText(value, element, message) {
    try {
      await navigator.clipboard.writeText(value);
      playCue("notice");
      notify(message);
    } catch {
      if (element instanceof HTMLTextAreaElement) {
        element.focus();
        element.select();
      } else {
        const range = document.createRange();
        range.selectNodeContents(element);
        const selection = getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }
      notify("Текст выделен. Скопируйте его в буфер обмена.");
    }
  }

  select("#copy-sha")?.addEventListener("click", () => {
    copyText(checksum, select("#sha"), "Контрольная сумма скопирована.");
  });

  const joinForm = select("#join-form");
  if (joinForm && recipient) {
    joinForm.hidden = false;
    if (select("#join-channel-link").hasAttribute("href")) select("#join-channel-status").hidden = true;

    const name = select("#join-name");
    const goal = select("#join-goal");
    const draft = select("#join-draft");
    const draftBody = select("#join-draft-body");
    const mailLink = select("#join-mailto");
    const submit = joinForm.querySelector('button[type="submit"]');
    const label = select("#join-submit-label");
    const hint = select("#join-send-hint");
    const status = select("#join-result");
    const api = !config.staticHosting && /^(https?):$/.test(location.protocol) ? "./api/applications" : null;
    let automaticDelivery = false;
    [name, goal].forEach(field => field.addEventListener("input", () => field.setCustomValidity("")));

    if (api) {
      fetch(api, { cache: "no-store", signal: AbortSignal.timeout(5000) })
        .then(response => response.ok ? response.json() : null)
        .then(result => {
          if (result?.available !== true) return;
          automaticDelivery = true;
          label.textContent = "Отправить анкету";
          hint.textContent = "Ответ придёт на указанный email.";
        })
        .catch(() => {});
    }

    function prepareDraft(data) {
      const subject = "Новый игрок · " + data.telegram;
      const body = [
        "Имя: " + data.name,
        "Telegram: " + data.telegram,
        "Email для ответа: " + data.email,
        "Подписка на Telegram подтверждена участником.",
        "",
        "Цели в проекте:",
        data.goal
      ].join("\n");
      mailLink.href = recipient + "?subject=" + encodeURIComponent(subject)
        + "&body=" + encodeURIComponent(body.replace(/\r?\n/g, "\r\n"));
      draftBody.value = body;
      draft.hidden = false;
    }

    joinForm.addEventListener("submit", async event => {
      event.preventDefault();
      if (submit.disabled) return;
      const applicant = name.value.trim();
      const purpose = goal.value.trim();
      name.setCustomValidity(applicant ? "" : "Укажите ваше имя.");
      goal.setCustomValidity(purpose ? "" : "Опишите ваши цели в проекте.");
      if (!joinForm.reportValidity()) return;

      const fields = new FormData(joinForm);
      const data = {
        name: applicant,
        email: fields.get("email").trim(),
        telegram: "@" + fields.get("telegram").replace(/^@/, ""),
        goal: purpose,
        subscribed: fields.has("subscribed")
      };
      draft.hidden = true;
      draftBody.value = "";
      mailLink.removeAttribute("href");
      if (!automaticDelivery) {
        prepareDraft(data);
        status.textContent = "Письмо подготовлено.";
        playCue("notice");
        return;
      }

      submit.disabled = true;
      status.textContent = "Отправляем анкету…";
      try {
        const response = await fetch(api, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
          signal: AbortSignal.timeout(40000)
        });
        if (response.ok && (await response.json()).sent === true) {
          joinForm.reset();
          status.textContent = "Анкета отправлена. Ответ придёт на указанный email.";
          playCue("notice");
        } else if (response.status === 429) {
          status.textContent = "Слишком много попыток. Попробуйте чуть позже.";
        } else if (response.status === 409) {
          status.textContent = "Анкета уже отправляется. Подождите немного.";
        } else if (response.status === 422) {
          status.textContent = "Проверьте имя, email, Telegram-username и цели.";
        } else {
          throw new Error("Application delivery failed");
        }
      } catch {
        prepareDraft(data);
        status.textContent = "Отправку не удалось подтвердить. Анкету можно отправить письмом.";
      } finally {
        submit.disabled = false;
      }
    });

    select("#join-copy").addEventListener("click", () => {
      copyText(draftBody.value, draftBody, "Текст анкеты скопирован.");
    });
  }

  const hero = select(".hero");
  if (hero) {
    const panel = select(".scene-panel");
    const controls = all(".scene-choice");
    const video = select(".hero-video");
    const videoControl = select(".video-control");
    let scene = "rotor";
    let selection = 0;
    let heroVisible = !("IntersectionObserver" in window);
    let videoEnabled = !motion.matches && !saveData;
    let videoFailed = false;

    function renderVideo(isPlaying) {
      video.classList.toggle("is-playing", isPlaying);
      videoControl.classList.toggle("is-playing", isPlaying);
      const label = isPlaying ? "Приостановить видео" : "Воспроизвести видео";
      videoControl.setAttribute("aria-label", label);
      videoControl.title = label;
    }

    function updateVideo() {
      if (!videoEnabled || videoFailed || scene !== "rotor" || !heroVisible || document.hidden || opening?.open) {
        video.pause();
        renderVideo(false);
        return;
      }
      if (!video.getAttribute("src")) video.src = "media/rotor.mp4";
      video.play().catch(error => {
        if (error.name === "AbortError") return;
        videoEnabled = false;
        renderVideo(false);
      });
    }

    panel.hidden = false;
    videoControl.hidden = false;
    renderVideo(false);
    video.addEventListener("playing", () => renderVideo(true));
    video.addEventListener("pause", () => renderVideo(false));
    video.addEventListener("error", () => {
      videoFailed = true;
      videoControl.hidden = true;
      renderVideo(false);
    });
    videoControl.addEventListener("click", () => {
      videoEnabled = !videoEnabled;
      playCue("select");
      updateVideo();
    });
    controls.forEach(control => control.addEventListener("click", async () => {
      const request = ++selection;
      const target = control.dataset.target;
      if (target === scene) return;
      const image = select('[data-scene="' + target + '"]');
      if (!image.getAttribute("src")) image.src = image.dataset.src;
      try {
        await image.decode();
      } catch {
        if (request === selection) notify("Не удалось загрузить кадр.");
        return;
      }
      if (request !== selection) return;
      playCue("select");
      select('[data-scene="' + scene + '"]').classList.remove("is-current");
      image.classList.add("is-current");
      scene = target;
      controls.forEach(button => button.setAttribute("aria-pressed", String(button === control)));
      videoControl.hidden = scene !== "rotor" || videoFailed;
      updateVideo();
    }));
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(([entry]) => {
        heroVisible = entry.isIntersecting && entry.intersectionRatio >= .16;
        updateVideo();
      }, { threshold: .16 }).observe(hero);
    } else {
      updateVideo();
    }
    document.addEventListener("visibilitychange", updateVideo);
    opening?.addEventListener("close", updateVideo);
    motion.addEventListener("change", event => {
      if (event.matches) {
        videoEnabled = false;
        updateVideo();
      }
    });
  }

  if ("IntersectionObserver" in window && "animate" in Element.prototype) {
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        if (!motion.matches && !entry.target.matches(":focus-within")) {
          entry.target.animate(
            [{ opacity: .55, transform: "translateY(13px)" }, { opacity: 1, transform: "none" }],
            { duration: 510, easing: "cubic-bezier(.2,.75,.28,1)" }
          );
        }
      });
    }, { threshold: .18 });
    all(".reveal").forEach(section => observer.observe(section));
  }
})();
