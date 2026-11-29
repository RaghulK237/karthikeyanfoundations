/* Karthikeyan Foundations — Main interactions */

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", () => {
    initHeader();
    initMobileNav();
    initHeroCarousel();
    initWhyUsPoints();
    initTestimonialSlider();
    initScrollAnimations();
    initContactForm();
  });
}

function initHeader() {
  const header = document.querySelector(".header");
  if (!header) return;

  window.addEventListener("scroll", () => {
    header.classList.toggle("scrolled", window.scrollY > 50);
  });
}

function initMobileNav() {
  const toggle = document.querySelector(".menu-toggle");
  const nav = document.querySelector(".mobile-nav");
  if (!toggle || !nav) return;

  toggle.addEventListener("click", () => {
    nav.classList.toggle("open");
    toggle.classList.toggle("active");
  });

  nav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      nav.classList.remove("open");
      toggle.classList.remove("active");
    });
  });
}

function initHeroCarousel() {
  const bgSlides = document.querySelectorAll(".hero-bg-slide");
  const contentSlides = document.querySelectorAll(".hero-content-slide");
  if (bgSlides.length === 0) return;

  let current = 0;
  setInterval(() => {
    // Background slide transition
    if (bgSlides.length > current) {
      bgSlides[current].classList.remove("active");
    }
    // Content slide transition
    if (contentSlides.length > current) {
      contentSlides[current].classList.remove("active");
    }

    current = (current + 1) % Math.max(bgSlides.length, contentSlides.length);

    if (bgSlides.length > current) {
      bgSlides[current].classList.add("active");
    }
    if (contentSlides.length > current) {
      contentSlides[current].classList.add("active");
    }
  }, 12000); // 12 seconds auto-transition
}

function initWhyUsPoints() {
  const points = document.querySelectorAll(".why-us-point-card");
  const centerLogo = document.querySelector(".why-us-central-logo-box");

  points.forEach((point) => {
    point.addEventListener("mouseenter", () => {
      points.forEach((p) => p.classList.remove("active"));
      point.classList.add("active");
      if (centerLogo) {
        centerLogo.style.boxShadow = "0 25px 60px rgba(123, 45, 38, 0.4)";
      }
    });

    point.addEventListener("mouseleave", () => {
      point.classList.remove("active");
      if (centerLogo) {
        centerLogo.style.boxShadow = "0 15px 40px rgba(123, 45, 38, 0.18)";
      }
    });
  });
}

function initTestimonialSlider() {
  const track = document.querySelector(".testimonial-track");
  const slides = document.querySelectorAll(".testimonial-slide");
  const prevBtn = document.querySelector(".testimonial-prev");
  const nextBtn = document.querySelector(".testimonial-next");
  const dotsContainer = document.querySelector(".testimonial-dots");

  if (!track || slides.length === 0) return;

  let current = 0;

  dotsContainer.innerHTML = "";
  slides.forEach((_, i) => {
    const dot = document.createElement("button");
    dot.classList.add("testimonial-dot");
    if (i === 0) dot.classList.add("active");
    dot.setAttribute("aria-label", `Go to customer story ${i + 1}`);
    dot.addEventListener("click", () => goTo(i));
    dotsContainer.appendChild(dot);
  });

  const dots = dotsContainer.querySelectorAll(".testimonial-dot");

  function goTo(index) {
    current = (index + slides.length) % slides.length;
    track.style.transform = `translateX(-${current * 100}%)`;
    dots.forEach((d, i) => d.classList.toggle("active", i === current));
  }

  prevBtn?.addEventListener("click", () => goTo(current - 1));
  nextBtn?.addEventListener("click", () => goTo(current + 1));

  let autoTimer = setInterval(() => goTo(current + 1), 7000);

  track.parentElement.addEventListener("mouseenter", () => clearInterval(autoTimer));
  track.parentElement.addEventListener("mouseleave", () => {
    autoTimer = setInterval(() => goTo(current + 1), 7000);
  });
}

function initScrollAnimations() {
  const elements = document.querySelectorAll(".fade-in");
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("visible");
        }
      });
    },
    { threshold: 0.12 }
  );

  elements.forEach((el) => observer.observe(el));
}

function validateGmailAddress(rawEmail) {
  const email = typeof rawEmail === "string" ? rawEmail.trim() : "";
  const parts = email.split("@");
  if (!email || email.length > 254 || parts.length !== 2) {
    return { valid: false, email, message: "Please enter a valid Gmail address ending in @gmail.com." };
  }
  const [localPart, domainPart] = parts;
  const localPattern = /^(?:[a-zA-Z0-9][a-zA-Z0-9.+_-]*[a-zA-Z0-9]|[a-zA-Z0-9])$/;
  if (
    domainPart.toLowerCase() !== "gmail.com" ||
    localPart.length < 1 ||
    localPart.length > 64 ||
    localPart.includes("..") ||
    !localPattern.test(localPart)
  ) {
    return { valid: false, email, message: "Please enter a valid Gmail address ending in @gmail.com." };
  }
  return { valid: true, email: `${localPart}@gmail.com` };
}

function validatePhoneNumber(rawPhone) {
  if (typeof rawPhone !== "string" || !/^\d{10}$/.test(rawPhone)) {
    return { valid: false, message: "Please enter a valid 10-digit phone number." };
  }
  return { valid: true, phone: rawPhone };
}

function initContactForm() {
  const form = document.querySelector("#enquiry-form") || document.querySelector(".contact-form form");
  if (!form) return;

  const btn = form.querySelector('button[type="submit"]');
  const feedbackEl = document.getElementById("enquiry-feedback");
  const turnstileContainer = document.getElementById("turnstile-widget");
  const originalBtnText = btn.textContent;

  const fieldElements = {
    name: { input: form.querySelector("#name"), errorEl: document.getElementById("name-error") },
    phone: { input: form.querySelector("#phone-input"), errorEl: document.getElementById("phone-error") },
    email: { input: form.querySelector("#email-input"), errorEl: document.getElementById("email-error") },
    interest: { input: form.querySelector("#interest"), errorEl: document.getElementById("interest-error") },
    message: { input: form.querySelector("#message"), errorEl: document.getElementById("message-error") }
  };

  let isSubmitting = false;
  let turnstileWidgetId = null;
  let turnstileToken = "";
  let resetBtnTimer = null;

  function setFieldError(fieldName, message) {
    const entry = fieldElements[fieldName];
    if (!entry) return;
    const group = entry.input?.closest(".form-group");
    if (message) {
      if (group) group.classList.add("has-error");
      if (entry.input) entry.input.setAttribute("aria-invalid", "true");
      if (entry.errorEl) {
        entry.errorEl.textContent = message;
        entry.errorEl.hidden = false;
      }
    } else {
      if (group) group.classList.remove("has-error");
      if (entry.input) entry.input.removeAttribute("aria-invalid");
      if (entry.errorEl) {
        entry.errorEl.textContent = "";
        entry.errorEl.hidden = true;
      }
    }
  }

  function clearAllFieldErrors() {
    Object.keys(fieldElements).forEach((key) => setFieldError(key, ""));
  }

  function showFeedback(message, type) {
    if (!feedbackEl) return;
    feedbackEl.textContent = message;
    feedbackEl.className = `form-feedback ${type}`;
    feedbackEl.hidden = false;
  }

  function clearFeedback(onlyType) {
    if (!feedbackEl) return;
    if (!onlyType || feedbackEl.classList.contains(onlyType)) {
      feedbackEl.textContent = "";
      feedbackEl.className = "form-feedback";
      feedbackEl.hidden = true;
    }
  }

  function resetTurnstile() {
    turnstileToken = "";
    if (window.turnstile && turnstileWidgetId !== null) {
      try {
        window.turnstile.reset(turnstileWidgetId);
      } catch {
        // Ignore reset failures if widget has not finished mounting
      }
    }
  }

  async function mountTurnstileWidget() {
    if (!turnstileContainer) return;

    try {
      const res = await fetch("/api/config", { cache: "no-store" });
      if (!res.ok) throw new Error("Config request failed");
      const config = await res.json();
      const siteKey = typeof config.turnstileSiteKey === "string" ? config.turnstileSiteKey.trim() : "";

      if (!siteKey) {
        turnstileContainer.innerHTML =
          '<p class="turnstile-notice">Security check is not configured yet. Please contact us by phone or try later.</p>';
        return;
      }

      const renderWidget = () => {
        if (!window.turnstile || typeof window.turnstile.render !== "function") {
          return false;
        }
        const widgetSize = window.innerWidth < 380 ? "compact" : "flexible";
        turnstileWidgetId = window.turnstile.render(turnstileContainer, {
          sitekey: siteKey,
          theme: "light",
          size: widgetSize,
          callback: (token) => {
            turnstileToken = token;
            clearFeedback("error");
          },
          "expired-callback": () => {
            turnstileToken = "";
            showFeedback("Security check expired. Please complete it again before submitting.", "error");
          },
          "error-callback": () => {
            turnstileToken = "";
            showFeedback("Security verification failed to load. Please refresh the page.", "error");
          }
        });
        return true;
      };

      if (!renderWidget()) {
        let attempts = 0;
        const pollTimer = setInterval(() => {
          attempts += 1;
          if (renderWidget()) {
            clearInterval(pollTimer);
          } else if (attempts >= 100) {
            clearInterval(pollTimer);
            turnstileContainer.innerHTML =
              '<p class="turnstile-notice">Unable to load security verification. Please disable content blockers and refresh the page.</p>';
          }
        }, 100);
      }
    } catch {
      turnstileContainer.innerHTML =
        '<p class="turnstile-notice">Unable to initialize security verification. Please refresh the page.</p>';
    }
  }

  mountTurnstileWidget();

  Object.entries(fieldElements).forEach(([fieldName, entry]) => {
    entry.input?.addEventListener("input", () => {
      setFieldError(fieldName, "");
      clearFeedback("error");
    });
    entry.input?.addEventListener("change", () => {
      setFieldError(fieldName, "");
      clearFeedback("error");
    });
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (resetBtnTimer) {
      clearTimeout(resetBtnTimer);
      resetBtnTimer = null;
    }

    clearAllFieldErrors();
    clearFeedback();

    const name = fieldElements.name.input?.value.trim() || "";
    const rawPhone = fieldElements.phone.input?.value || "";
    const rawEmail = fieldElements.email.input?.value || "";
    const interest = fieldElements.interest.input?.value.trim() || "";
    const message = fieldElements.message.input?.value.trim() || "";
    const websiteUrl = form.querySelector("#website-url")?.value || "";

    let firstInvalidInput = null;

    if (!name || name.length < 2 || name.length > 100 || !/[a-zA-Z\u00C0-\u024F\u0B80-\u0BFF]/.test(name) || /[<>]/.test(name) || /(?:https?:\/\/|www\.)\S+/i.test(name)) {
      setFieldError("name", !name ? "Full Name is required." : "Please enter a valid Full Name (2 to 100 characters).");
      firstInvalidInput = firstInvalidInput || fieldElements.name.input;
    }

    const phoneCheck = validatePhoneNumber(rawPhone);
    if (!phoneCheck.valid) {
      setFieldError("phone", phoneCheck.message);
      firstInvalidInput = firstInvalidInput || fieldElements.phone.input;
    }

    const emailCheck = validateGmailAddress(rawEmail);
    if (!emailCheck.valid) {
      setFieldError("email", emailCheck.message);
      firstInvalidInput = firstInvalidInput || fieldElements.email.input;
    }

    if (!interest) {
      setFieldError("interest", "Please select what you are Interested In.");
      firstInvalidInput = firstInvalidInput || fieldElements.interest.input;
    }

    if (!message || message.length > 2000) {
      setFieldError("message", !message ? "Message is required." : "Message must not exceed 2000 characters.");
      firstInvalidInput = firstInvalidInput || fieldElements.message.input;
    }

    if (firstInvalidInput) {
      firstInvalidInput.focus();
      return;
    }

    const activeToken =
      turnstileToken ||
      (window.turnstile && turnstileWidgetId !== null ? window.turnstile.getResponse(turnstileWidgetId) : "");

    if (!activeToken) {
      showFeedback("Please complete the security verification check before submitting.", "error");
      return;
    }

    isSubmitting = true;
    btn.disabled = true;
    form.setAttribute("aria-busy", "true");
    btn.textContent = "Sending Enquiry...";
    btn.style.backgroundColor = "#ffb300";
    showFeedback("Sending your enquiry, please wait...", "loading");

    const payload = {
      name,
      phone: phoneCheck.phone,
      email: emailCheck.email,
      interest,
      message,
      website_url: websiteUrl,
      turnstileToken: activeToken
    };

    try {
      const response = await fetch("/api/enquiry", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });

      const result = await response.json().catch(() => ({}));

      if (response.ok && result.success) {
        btn.textContent = "Thank You! Enquiry Sent.";
        btn.style.backgroundColor = "#2e7d32";
        showFeedback(
          result.message || "Thank you! Your enquiry has been sent and a confirmation email is on its way.",
          "success"
        );
        form.reset();
        clearAllFieldErrors();
        resetTurnstile();

        resetBtnTimer = setTimeout(() => {
          btn.textContent = originalBtnText;
          btn.style.backgroundColor = "";
        }, 4000);
      } else {
        if (result.field && fieldElements[result.field]) {
          setFieldError(result.field, result.message);
          fieldElements[result.field].input?.focus();
          clearFeedback();
        } else {
          showFeedback(result.message || "Unable to send your enquiry. Please check your details and try again.", "error");
        }
        btn.textContent = originalBtnText;
        btn.style.backgroundColor = "";
        resetTurnstile();
      }
    } catch {
      showFeedback("Unable to connect to the enquiry server. Please try again or call us directly.", "error");
      btn.textContent = originalBtnText;
      btn.style.backgroundColor = "";
      resetTurnstile();
    } finally {
      isSubmitting = false;
      btn.disabled = false;
      form.removeAttribute("aria-busy");
    }
  });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    validateGmailAddress,
    validatePhoneNumber
  };
}
