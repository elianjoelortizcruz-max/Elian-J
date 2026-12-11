const elements = {
  conversation: document.querySelector("#conversation"),
  composer: document.querySelector("#composer"),
  input: document.querySelector("#messageInput"),
  send: document.querySelector("#sendButton"),
  suggestions: document.querySelector("#suggestions"),
  historyList: document.querySelector("#historyList"),
  sidebar: document.querySelector("#sidebar"),
  modal: document.querySelector("#modalBackdrop")
};

const storageKey = "elian-ai-chats";
const textFileTypes = new Set(["txt", "md", "csv", "json", "html", "xml"]);
let chats = loadChats();
let activeChatId = chats[0]?.id || null;
let pendingMode = "chat";
let pendingImage = null;
let generatedObjectUrls = [];
let isSending = false;

function loadChats() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return Array.isArray(saved) ? saved.filter(chat =>
      chat &&
      typeof chat.id === "string" &&
      typeof chat.title === "string" &&
      Array.isArray(chat.messages) &&
      chat.messages.every(message =>
        message &&
        ["user", "assistant"].includes(message.role) &&
        typeof message.content === "string" &&
        (message.imageUrl === undefined || typeof message.imageUrl === "string")
      )
    ) : [];
  } catch (error) {
    console.error("Could not load saved chats.", error);
    return [];
  }
}

function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function saveChats() {
  try {
    const persistable = chats.map(chat => ({
      ...chat,
      messages: chat.messages.map(message => ({
        role: message.role,
        content: message.content,
        ...(typeof message.imageUrl === "string" && !message.imageUrl.startsWith("blob:") ? { imageUrl: message.imageUrl } : {})
      }))
    }));
    localStorage.setItem(storageKey, JSON.stringify(persistable));
  } catch (error) {
    console.error("Could not save chat history.", error);
    showNotice("Chat history could not be saved. Export important work before leaving this page.");
  }
  renderHistory();
}

function showNotice(message) {
  const notice = document.createElement("p");
  notice.className = "notice";
  notice.textContent = message;
  elements.conversation.appendChild(notice);
}

function activeChat() {
  return chats.find(chat => chat.id === activeChatId);
}

function ensureChat(firstMessage = "") {
  let chat = activeChat();
  if (!chat) {
    chat = { id: uid(), title: firstMessage.slice(0, 32) || "New chat", messages: [] };
    chats.unshift(chat);
    activeChatId = chat.id;
  }
  return chat;
}

function renderHistory() {
  elements.historyList.replaceChildren();
  chats.slice(0, 12).forEach(chat => {
    const button = document.createElement("button");
    button.className = `history-item${chat.id === activeChatId ? " active" : ""}`;
    button.textContent = chat.title;
    button.addEventListener("click", () => {
      activeChatId = chat.id;
      renderChat();
      elements.sidebar.classList.remove("open");
    });
    elements.historyList.appendChild(button);
  });
}

function renderChat() {
  const chat = activeChat();
  if (!chat || chat.messages.length === 0) {
    elements.conversation.innerHTML = `
      <div class="welcome" id="welcome">
        <div class="welcome-mark">E</div>
        <h1>Good evening, Elian</h1>
        <p>What can I help you create?</p>
      </div>`;
    elements.suggestions.style.display = "grid";
    renderHistory();
    return;
  }

  elements.suggestions.style.display = "none";
  elements.conversation.innerHTML = '<div class="message-stream" id="messageStream"></div>';
  const stream = document.querySelector("#messageStream");
  chat.messages.forEach(message => stream.appendChild(createMessage(message)));
  elements.conversation.scrollTop = elements.conversation.scrollHeight;
  renderHistory();
}

function createMessage(message) {
  const article = document.createElement("article");
  article.className = `message ${message.role}`;
  const avatar = document.createElement("div");
  avatar.className = "message-avatar";
  avatar.textContent = "E";
  const content = document.createElement("div");
  content.className = "message-content";
  content.textContent = message.content;
  article.append(avatar, content);

  if (message.imageUrl) {
    const image = document.createElement("img");
    image.className = "message-image";
    image.src = message.imageUrl;
    image.alt = "AI-generated image";
    content.appendChild(image);
    const tools = document.createElement("div");
    tools.className = "message-tools";
    const download = document.createElement("button");
    download.type = "button";
    download.textContent = "Download image";
    download.addEventListener("click", async () => {
      try {
        const response = await fetch(message.imageUrl);
        if (!response.ok) throw new Error(`Image download returned ${response.status}`);
        downloadBlob(await response.blob(), "elian-generated-image.png");
      } catch (error) {
        console.error("Could not download the generated image.", error);
        const openImage = document.createElement("a");
        openImage.href = message.imageUrl;
        openImage.target = "_blank";
        openImage.rel = "noopener noreferrer";
        openImage.textContent = "Open image";
        tools.replaceChildren(openImage);
        showNotice("This provider blocked direct image downloads; use Open image instead.");
      }
    });
    tools.appendChild(download);
    content.appendChild(tools);
  } else if (message.role === "assistant" && message.content) {
    const tools = document.createElement("div");
    tools.className = "message-tools";
    const download = document.createElement("button");
    download.type = "button";
    download.textContent = "Download .md";
    download.addEventListener("click", () => downloadFile(`${message.content}\n`, "elian-writing.md", "text/markdown"));
    tools.appendChild(download);
    content.appendChild(tools);
  }
  return article;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadFile(contents, filename, contentType) {
  downloadBlob(new Blob([contents], { type: contentType }), filename);
}

async function callApi(chat, image = null) {
  const endpoint = localStorage.getItem("elian-api-endpoint");
  const key = localStorage.getItem("elian-api-key");
  const model = localStorage.getItem("elian-api-model") || "gpt-4o-mini";
  if (!endpoint || !key) return null;

  const messages = chat.messages.map(message => ({ role: message.role, content: message.content }));
  if (image && messages.length) {
    const last = messages[messages.length - 1];
    last.content = [
      { type: "text", text: last.content },
      { type: "image_url", image_url: { url: image.dataUrl } }
    ];
  }
  const response = await fetch(`${endpoint.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${key}` },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: "You are Elian, a helpful creative assistant. Write requested essays, paragraphs, summaries, stories, and book drafts in the requested style and length. Be clear about uncertainty and do not claim to have generated images unless the image tool did so." },
        ...messages
      ],
      stream: false
    })
  });
  if (!response.ok) throw new Error(`Text service returned ${response.status}`);
  const data = await response.json();
  const content = data.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("The text service returned no usable text.");
  }
  return content;
}

async function generateImage(prompt) {
  const endpoint = localStorage.getItem("elian-api-endpoint");
  const key = localStorage.getItem("elian-api-key");
  const model = localStorage.getItem("elian-image-model") || "dall-e-3";
  if (!endpoint || !key) return null;

  const response = await fetch(`${endpoint.replace(/\/$/, "")}/images/generations`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${key}` },
    body: JSON.stringify({ model, prompt, n: 1, size: "1024x1024" })
  });
  if (!response.ok) throw new Error(`Image service returned ${response.status}`);
  const data = await response.json();
  const result = data.data?.[0];
  if (typeof result?.url === "string") {
    const imageUrl = new URL(result.url);
    if (imageUrl.protocol !== "https:" && imageUrl.protocol !== "http:") {
      throw new Error("The image service returned an unsupported image URL.");
    }
    return { imageUrl: imageUrl.href, content: "Here is your generated image." };
  }
  if (typeof result?.b64_json === "string") {
    const binary = atob(result.b64_json);
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    const objectUrl = URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
    generatedObjectUrls.push(objectUrl);
    return { imageUrl: objectUrl, content: "Here is your generated image. Download it now; this generated image is not stored in chat history." };
  }
  throw new Error("The image service returned no image.");
}

function isImageRequest(text) {
  return pendingMode === "image" || /\b(generate|create|make|draw)\b.{0,30}\b(image|picture|poster|illustration|artwork)\b/i.test(text);
}

function localDemoResponse(message) {
  const normalized = message.toLowerCase();
  if (/\b(hello|hi)\b/.test(normalized)) {
    return "Hello! I’m Elian. I can help draft essays, paragraphs, summaries, stories, and more. Connect an AI provider in Settings to generate full responses.";
  }
  if (isImageRequest(message)) {
    return "Image generation needs a connected image-capable provider. Add an OpenAI-compatible endpoint and image model in Settings to create and download images or posters.";
  }
  return "Your request is ready, but full AI writing needs a connected provider. Open Settings in the sidebar and add an OpenAI-compatible endpoint, API key, and model. You can also import text files and export responses or chat backups.";
}

async function sendMessage(text) {
  if (isSending) return;
  isSending = true;
  elements.input.disabled = true;
  elements.send.disabled = true;
  const chat = ensureChat(text);
  const imageRequest = isImageRequest(text);
  const image = pendingImage;
  pendingImage = null;
  chat.messages.push({ role: "user", content: text });
  if (chat.messages.length === 1) chat.title = text.slice(0, 32);
  saveChats();
  renderChat();

  let stream = document.querySelector("#messageStream");
  if (!stream) {
    elements.conversation.innerHTML = '<div class="message-stream" id="messageStream"></div>';
    stream = document.querySelector("#messageStream");
  }
  const typing = document.createElement("article");
  typing.className = "message assistant";
  typing.innerHTML = '<div class="message-avatar">E</div><div class="message-content"><span class="typing"><i></i><i></i><i></i></span></div>';
  stream.appendChild(typing);

  let responseMessage;
  try {
    if (imageRequest) {
      responseMessage = await generateImage(text);
      if (!responseMessage) responseMessage = { role: "assistant", content: localDemoResponse(text) };
    } else {
      const reply = await callApi(chat, image);
      responseMessage = { role: "assistant", content: reply || localDemoResponse(text) };
    }
  } catch (error) {
    console.error("AI request failed.", error);
    responseMessage = { role: "assistant", content: `I couldn’t complete that request. ${error.message}` };
  }

  typing.remove();
  const assistantMessage = { ...responseMessage, role: "assistant" };
  chat.messages.push(assistantMessage);
  saveChats();
  stream.appendChild(createMessage(assistantMessage));
  elements.conversation.scrollTop = elements.conversation.scrollHeight;
  pendingMode = "chat";
  isSending = false;
  elements.input.disabled = false;
  elements.send.disabled = !elements.input.value.trim();
}

elements.input.addEventListener("input", () => {
  elements.input.style.height = "auto";
  elements.input.style.height = `${Math.min(elements.input.scrollHeight, 160)}px`;
  elements.send.disabled = isSending || !elements.input.value.trim();
});

elements.input.addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    if (elements.input.value.trim()) elements.composer.requestSubmit();
  }
});

elements.composer.addEventListener("submit", event => {
  event.preventDefault();
  const text = elements.input.value.trim();
  if (!text) return;
  elements.input.value = "";
  elements.input.style.height = "auto";
  elements.send.disabled = true;
  sendMessage(text);
});

elements.suggestions.addEventListener("click", event => {
  const button = event.target.closest("[data-prompt]");
  if (!button) return;
  pendingMode = button.dataset.mode || "chat";
  elements.input.value = button.dataset.prompt;
  elements.input.dispatchEvent(new Event("input"));
  elements.input.focus();
});

document.querySelector("#newChat").addEventListener("click", () => {
  activeChatId = null;
  pendingImage = null;
  pendingMode = "chat";
  renderChat();
  elements.sidebar.classList.remove("open");
  elements.input.focus();
});
document.querySelector("#brandButton").addEventListener("click", () => document.querySelector("#newChat").click());
document.querySelector("#openSidebar").addEventListener("click", () => elements.sidebar.classList.add("open"));
document.querySelector("#closeSidebar").addEventListener("click", () => elements.sidebar.classList.remove("open"));

document.querySelector("#attachButton").addEventListener("click", () => document.querySelector("#fileInput").click());
document.querySelector("#fileInput").addEventListener("change", async event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  const extension = file.name.split(".").pop().toLowerCase();
  try {
    if (file.size > 5 * 1024 * 1024) {
      showNotice("Files must be 5 MB or smaller.");
      return;
    }
    pendingImage = null;
    if (file.type.startsWith("image/")) {
      pendingImage = { name: file.name, dataUrl: await readFile(file, "dataUrl") };
      elements.input.value = `Review this image: ${file.name}`;
    } else if (textFileTypes.has(extension)) {
      const text = await file.text();
      elements.input.value = `Use this imported file as context (${file.name}):\n\n${text}`.slice(0, 12000);
    } else {
      showNotice("This file type is not supported. Import a text, Markdown, CSV, JSON, HTML, XML, or image file.");
      return;
    }
    elements.input.dispatchEvent(new Event("input"));
    elements.input.focus();
  } catch (error) {
    console.error("Could not read the selected file.", error);
    showNotice(`Could not read ${file.name}.`);
  }
});

function readFile(file, mode) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error("File could not be read."));
    if (mode === "dataUrl") reader.readAsDataURL(file);
  });
}

document.querySelector("#importChats").addEventListener("click", () => document.querySelector("#backupInput").click());
document.querySelector("#backupInput").addEventListener("change", async event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  try {
    if (file.size > 5 * 1024 * 1024) {
      throw new Error("Chat backup files must be 5 MB or smaller.");
    }
    const imported = JSON.parse(await file.text());
    if (!Array.isArray(imported) || !imported.every(chat =>
      chat && typeof chat.title === "string" && Array.isArray(chat.messages) &&
      chat.messages.every(message => message && ["user", "assistant"].includes(message.role) && typeof message.content === "string")
    )) throw new Error("The file is not a valid Elian chat backup.");
    const additions = imported.map(chat => ({
      id: uid(),
      title: chat.title.slice(0, 100),
      messages: chat.messages.slice(0, 500).map(message => ({
        role: message.role,
        content: message.content.slice(0, 120000),
        ...(typeof message.imageUrl === "string" && /^https?:\/\//i.test(message.imageUrl) ? { imageUrl: message.imageUrl } : {})
      }))
    }));
    chats = [...additions, ...chats].slice(0, 200);
    activeChatId = additions[0]?.id || activeChatId;
    saveChats();
    renderChat();
  } catch (error) {
    console.error("Could not import chat backup.", error);
    showNotice(error.message || "Could not import this chat backup.");
  }
});

document.querySelector("#exportChats").addEventListener("click", () => {
  if (!chats.length) {
    showNotice("There are no chats to export yet.");
    return;
  }
  downloadFile(JSON.stringify(chats, null, 2), "elian-chats.json", "application/json");
});

document.querySelector("#settingsButton").addEventListener("click", () => {
  document.querySelector("#apiEndpoint").value = localStorage.getItem("elian-api-endpoint") || "";
  document.querySelector("#apiKey").value = localStorage.getItem("elian-api-key") || "";
  document.querySelector("#apiModel").value = localStorage.getItem("elian-api-model") || "";
  document.querySelector("#imageModel").value = localStorage.getItem("elian-image-model") || "";
  elements.modal.hidden = false;
});
document.querySelector("#modelPicker").addEventListener("click", () => document.querySelector("#settingsButton").click());
document.querySelector("#shareConversation").addEventListener("click", async () => {
  const chat = activeChat();
  if (!chat || !chat.messages.length) {
    showNotice("Start a conversation before sharing it.");
    return;
  }
  const content = `# ${chat.title}\n\n${chat.messages.map(message =>
    `## ${message.role === "user" ? "You" : "Elian"}\n\n${message.content}`
  ).join("\n\n")}\n`;
  try {
    if (navigator.share) {
      await navigator.share({ title: chat.title, text: content });
    } else if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(content);
      showNotice("Conversation copied to the clipboard.");
    } else {
      downloadFile(content, "elian-conversation.md", "text/markdown");
      showNotice("Conversation downloaded as Markdown.");
    }
  } catch (error) {
    if (error.name !== "AbortError") {
      console.error("Could not share the conversation.", error);
      showNotice("Could not share this conversation.");
    }
  }
});
document.querySelector("#closeSettings").addEventListener("click", () => elements.modal.hidden = true);
elements.modal.addEventListener("click", event => {
  if (event.target === elements.modal) elements.modal.hidden = true;
});
document.querySelector("#saveSettings").addEventListener("click", () => {
  localStorage.setItem("elian-api-endpoint", document.querySelector("#apiEndpoint").value.trim());
  localStorage.setItem("elian-api-key", document.querySelector("#apiKey").value.trim());
  localStorage.setItem("elian-api-model", document.querySelector("#apiModel").value.trim());
  localStorage.setItem("elian-image-model", document.querySelector("#imageModel").value.trim());
  document.querySelector("#modelName").textContent = document.querySelector("#apiModel").value.trim() || "Elian 1.0";
  elements.modal.hidden = true;
});

document.addEventListener("keydown", event => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    document.querySelector("#newChat").click();
  }
  if (event.key === "Escape") elements.modal.hidden = true;
});

renderHistory();
renderChat();
document.querySelector("#modelName").textContent = localStorage.getItem("elian-api-model") || "Elian 1.0";
window.addEventListener("pagehide", () => generatedObjectUrls.forEach(url => URL.revokeObjectURL(url)));
