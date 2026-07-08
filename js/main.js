/* Karthikeyan Foundations — Main interactions */

document.addEventListener("DOMContentLoaded", () => {
  initHeader();
  initMobileNav();
  initHeroCarousel();
  initWhyUsPoints();
  initTestimonialSlider();
  initScrollAnimations();
  initContactForm();
});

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

function initContactForm() {
  const form = document.querySelector(".contact-form form");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();

    const btn = form.querySelector('button[type="submit"]');
    const originalText = btn.textContent;

    // Get form field values
    const name = form.querySelector("#name").value;
    const phone = form.querySelector("#phone-input").value;
    const email = form.querySelector("#email-input").value;
    const interest = form.querySelector("#interest").value;
    const message = form.querySelector("#message").value;

    // Basic Validation
    if (!name || !phone || !interest) {
      alert("Please fill in Name, Phone, and Interested In fields.");
      return;
    }

    // Set Loading State
    btn.textContent = "Sending Enquiry...";
    btn.disabled = true;
    btn.style.backgroundColor = "#ffb300"; // yellow loading

    const payload = { name, phone, email, interest, message };

    try {
      // Send POST request directly to Node.js /api/enquiry API
      const response = await fetch('/api/enquiry', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      const result = await response.json();

      if (response.ok && result.success) {
        // Success response
        btn.textContent = "Thank You! Enquiry Sent.";
        btn.style.backgroundColor = "#2e7d32"; // green success
        form.reset();
      } else {
        // Server error response
        console.error("Enquiry submission failed on server:", result.message || "Unknown error");
        btn.textContent = "Submission Failed. Try Again.";
        btn.style.backgroundColor = "#d32f2f"; // red error
      }
    } catch (error) {
      // Network/Server connection error
      console.error("Connection to enquiry API failed:", error);
      btn.textContent = "Server Connection Offline.";
      btn.style.backgroundColor = "#d32f2f"; // red error
    }

    // Reset Button state after a few seconds
    setTimeout(() => {
      btn.textContent = originalText;
      btn.disabled = false;
      btn.style.backgroundColor = "";
    }, 4000);
  });
}

