
const API_BASE = "https://prompter-ai.onrender.com";

const $ = (id) => document.getElementById(id);

const description = $("description");
const promptText = $("promptText");
const generatePromptButton = $("generatePrompt");
const generateImageButton = $("generateImage");
const copyButton = $("copyPrompt");

const historyKey = "prompter-history-v1";

let currentPrompt = "";
let currentImage = "";

// TOAST MESSAGE
function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("show");

  clearTimeout(toast.timer);

  toast.timer = setTimeout(() => {
    el.classList.remove("show");
  }, 2600);
}

// BUTTON LOADING
function setBusy(button, busy, label) {
  button.disabled = busy;

  if (busy) {
    button.dataset.original = button.innerHTML;

    button.innerHTML = `
      <span class="loader"
        style="width:14px;height:14px;display:inline-block;vertical-align:middle">
      </span> ${label}
    `;
  } else if (button.dataset.original) {
    button.innerHTML = button.dataset.original;
  }
}

// API RESPONSE HANDLER
async function getResponseData(response) {
  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error("Invalid response from server.");
  }

  if (!response.ok) {
    throw new Error(data.error || "Something went wrong.");
  }

  return data;
}

// HISTORY
function getHistory() {
  try {
    return JSON.parse(
      localStorage.getItem(historyKey) || "[]"
    );
  } catch {
    return [];
  }
}

function saveHistory(item) {
  const list = getHistory();

  list.unshift({
    ...item,
    id: Date.now()
  });

  localStorage.setItem(
    historyKey,
    JSON.stringify(list.slice(0, 30))
  );

  updateHistoryCount();
}

function updateHistoryCount() {
  $("historyCount").textContent = getHistory().length;
}

// SHOW GENERATED PROMPT
function showPrompt(prompt) {
  currentPrompt = prompt;

  promptText.textContent = prompt;
  promptText.classList.remove("empty");

  $("wordCount").textContent =
    `${prompt.trim().split(/\s+/).length} words`;

  copyButton.disabled = false;
  generateImageButton.disabled = false;
}

// DESCRIPTION COUNTER
description.addEventListener("input", () => {
  $("charCount").textContent =
    `${description.value.length} / 5000`;
});

// EXAMPLE CHIPS
document.querySelectorAll(".example-chip").forEach(button => {
  button.addEventListener("click", () => {
    description.value = button.dataset.example;

    description.dispatchEvent(
      new Event("input")
    );

    description.focus();
  });
});

// GENERATE PROMPT
generatePromptButton.addEventListener("click", async () => {
  const idea = description.value.trim();

  if (idea.length < 3) {
    return toast("Describe your image idea first.");
  }

  setBusy(
    generatePromptButton,
    true,
    "Building your prompt..."
  );

  try {
    const response = await fetch(
      `${API_BASE}/api/prompt`,
      {
        method: "POST",

        headers: {
          "Content-Type": "application/json"
        },

        body: JSON.stringify({
          description: idea,
          style: $("style").value,
          aspect: $("aspect").value,
          outputLanguage: $("outputLanguage").value
        })
      }
    );

    const data = await getResponseData(response);

    if (!data.prompt) {
      throw new Error("No prompt received from server.");
    }

    showPrompt(data.prompt);

    saveHistory({
      idea,
      prompt: data.prompt,
      style: $("style").value,
      image: ""
    });

    toast("Your professional prompt is ready ✦");

  } catch (error) {
    console.error("Prompt Error:", error);

    toast(error.message || "Prompt generation failed.");

  } finally {
    setBusy(generatePromptButton, false);
  }
});

// GENERATE IMAGE
generateImageButton.addEventListener("click", async () => {
  if (!currentPrompt) return;

  setBusy(
    generateImageButton,
    true,
    "Generating image..."
  );

  $("previewPlaceholder").hidden = true;
  $("generatedImage").hidden = true;
  $("downloadImage").hidden = true;
  $("imageLoading").hidden = false;

  try {
    const response = await fetch(
      `${API_BASE}/api/image`,
      {
        method: "POST",

        headers: {
          "Content-Type": "application/json"
        },

        body: JSON.stringify({
          prompt: currentPrompt
        })
      }
    );

    const data = await getResponseData(response);

    if (!data.image) {
      throw new Error("No image received from server.");
    }

    currentImage = data.image;

    $("generatedImage").src = currentImage;
    $("generatedImage").hidden = false;

    $("downloadImage").hidden = false;
    $("imageLoading").hidden = true;

    toast("Your image is ready. Looking good!");

  } catch (error) {
    console.error("Image Error:", error);

    $("imageLoading").hidden = true;
    $("previewPlaceholder").hidden = false;

    toast(error.message || "Image generation failed.");

  } finally {
    setBusy(generateImageButton, false);
  }
});

// COPY PROMPT
copyButton.addEventListener("click", async () => {
  if (!currentPrompt) return;

  try {
    await navigator.clipboard.writeText(currentPrompt);

    toast("Prompt copied to clipboard.");

  } catch (error) {
    console.error("Clipboard Error:", error);

    toast("Clipboard access unavailable in this browser.");
  }
});

// DOWNLOAD IMAGE
$("downloadImage").addEventListener("click", () => {
  if (!currentImage) return;

  const link = document.createElement("a");

  link.href = currentImage;
  link.download = "prompter-creation.png";

  document.body.appendChild(link);
  link.click();
  link.remove();
});

// RENDER HISTORY
function renderHistory() {
  const list = getHistory();
  const container = $("historyList");

  container.innerHTML = "";

  if (!list.length) {
    container.innerHTML = `
      <p class="empty-history">
        Your saved prompts will appear here.
        Create your first one in the Prompt Studio.
      </p>
    `;

    return;
  }

  list.forEach(item => {
    const card = document.createElement("article");

    card.className = "history-item";

    const title = document.createElement("strong");

    title.textContent =
      item.idea.length > 70
        ? item.idea.slice(0, 70) + "…"
        : item.idea;

    const body = document.createElement("p");

    body.textContent =
      item.prompt.slice(0, 180) +
      (item.prompt.length > 180 ? "…" : "");

    card.append(title, body);

    card.addEventListener("click", () => {
      description.value = item.idea;

      description.dispatchEvent(
        new Event("input")
      );

      showPrompt(item.prompt);

      currentImage = item.image || "";

      if (currentImage) {
        $("generatedImage").src = currentImage;
        $("generatedImage").hidden = false;

        $("previewPlaceholder").hidden = true;
        $("downloadImage").hidden = false;

      } else {
        $("generatedImage").hidden = true;
        $("previewPlaceholder").hidden = false;
        $("downloadImage").hidden = true;
      }

      $("historyOverlay").hidden = true;

      toast("Loaded from your history.");
    });

    container.append(card);
  });
}

// HISTORY BUTTONS
$("historyButton").addEventListener("click", () => {
  renderHistory();

  $("historyOverlay").hidden = false;
});

$("closeHistory").addEventListener("click", () => {
  $("historyOverlay").hidden = true;
});

$("historyOverlay").addEventListener("click", event => {
  if (event.target === $("historyOverlay")) {
    $("historyOverlay").hidden = true;
  }
});

$("clearHistory").addEventListener("click", () => {
  localStorage.removeItem(historyKey);

  updateHistoryCount();
  renderHistory();

  toast("Prompt history cleared.");
});

// SERVER STATUS
async function checkServerStatus() {
  const statusText = $("statusText");

  try {
    const response = await fetch(
      `${API_BASE}/api/status`
    );

    const data = await getResponseData(response);

    if (data.geminiConfigured) {
      statusText.textContent = "AI connected";
      statusText.style.color = "";
    } else {
      statusText.textContent = "Setup API key";
      statusText.style.color = "#e4b66c";
    }

  } catch (error) {
    console.error("Status Error:", error);

    statusText.textContent = "Offline";
  }
}

// INITIALIZE APP
updateHistoryCount();
checkServerStatus();
