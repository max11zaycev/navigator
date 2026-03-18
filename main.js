// main.js

// ────────────────────────────────────────────────
//  Глобальные переменные / подготовка
// ────────────────────────────────────────────────

let fontReady;
async function loadDejaVuOnce() {
  if (fontReady) return fontReady;

  fontReady = (async () => {
    try {
      const { jsPDF } = window.jspdf;

      // Проверяем, может шрифт уже добавлен
      if (jsPDF.API.__fontMetrics && jsPDF.API.__fontMetrics.DejaVuSans) {
        return;
      }

      // Альтернативный URL на случай проблем с jsdelivr
      const url =
        "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";

      // Создаем шрифт через base64
      const fontBase64 = `AAEAAAAPAIAAA...`; // Здесь должен быть полный base64 шрифта

      // ИЛИ используем прямой URL
      const fontUrl =
        "https://raw.githubusercontent.com/dejavu-fonts/dejavu-fonts/master/ttf/DejaVuSans.ttf";

      try {
        const response = await fetch(fontUrl);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const arrayBuffer = await response.arrayBuffer();
        const uint8Array = new Uint8Array(arrayBuffer);
        const base64String = btoa(String.fromCharCode.apply(null, uint8Array));

        // Добавляем шрифт в jsPDF
        jsPDF.API.events.push([
          "addFonts",
          function () {
            this.addFileToVFS("DejaVuSans.ttf", base64String);
            this.addFont("DejaVuSans.ttf", "DejaVuSans", "normal");
            this.addFont("DejaVuSans.ttf", "DejaVuSans", "bold");
            this.addFont("DejaVuSans.ttf", "DejaVuSans", "italic");
            this.addFont("DejaVuSans.ttf", "DejaVuSans", "bolditalic");
          },
        ]);

        console.log("Шрифт DejaVuSans успешно загружен");
      } catch (fetchError) {
        console.warn(
          "Не удалось загрузить шрифт, используем стандартный:",
          fetchError,
        );
        // Используем стандартный шрифт, если не удалось загрузить DejaVu
      }
    } catch (error) {
      console.error("Ошибка при загрузке шрифта:", error);
      throw error;
    }
  })();

  return fontReady;
}

// Глобальная карта для undo-стеков
const undoStacks = new Map();

// ────────────────────────────────────────────────
//  Основные функции для работы с этапами
// ────────────────────────────────────────────────

function updateTotal(stage) {
    const substeps = Array.from(stage.querySelectorAll(".substep"));
    let currentStart = 0;
    let maxEnd = 0;
    
    substeps.forEach((sub) => {
        const durInput = sub.querySelector(".duration-field input");
        const offsetInput = sub.querySelector(".offset-field input");
        
        const dur = parseFloat(durInput?.value.replace(",", ".")) || 0;
        const offset = parseFloat(offsetInput?.value.replace(",", ".")) || 0;
        
        const start = currentStart + offset;
        const end = start + dur;
        
        // 🔹 Та же логика, что и в updateGantt для обработки отрицательных offset
        if (offset >= 0) {
            // Стандартное последовательное выполнение
            currentStart = end;
        } else {
            // Параллельное выполнение (нахлест): курсор сдвигается только если задача выступает дальше
            if (end > currentStart) {
                currentStart = end;
            }
        }
        
        if (end > maxEnd) maxEnd = end;
    });
    
    const finalTotal = Math.max(maxEnd, 0);
    stage.querySelector(".total-wrapper span").textContent = finalTotal
        .toFixed(1)
        .replace(/\.0$/, "");
}

function updateGantt(stage) {
    const substeps = Array.from(stage.querySelectorAll(".substep"));
    const bars = Array.from(stage.querySelectorAll(".gantt-bar"));
    const tracks = Array.from(stage.querySelectorAll(".gantt-track"));
    
    let currentStart = 0;
    let maxEnd = 0;

    substeps.forEach((sub, i) => {
        const durInput = sub.querySelector(".duration-field input");
        const offsetInput = sub.querySelector(".offset-field input");
        
        const dur = parseFloat(durInput?.value.replace(",", ".")) || 0;
        const offset = parseFloat(offsetInput?.value.replace(",", ".")) || 0;
        
        const bar = bars[i];
        const start = currentStart + offset;
        
        if (bar) {
            bar.style.marginLeft = Math.max(0, start * 60) + "px";
            bar.style.width = Math.max(0, dur * 60) + "px";
        }

        // 🔹 Логика для отрицательных offset (нахлесты)
        const taskEnd = start + dur;
        
        if (offset >= 0) {
            // Стандартное последовательное выполнение
            currentStart = taskEnd;
        } else {
            // Параллельное выполнение: курсор сдвигается только если задача выступает дальше
            if (taskEnd > currentStart) {
                currentStart = taskEnd;
            }
        }
        
        if (taskEnd > maxEnd) maxEnd = taskEnd;
    });

    const ganttInner = stage.querySelector(".gantt-inner");
    if (ganttInner) {
        ganttInner.style.width = (maxEnd * 60 + 100) + "px";
        updateMonthsHeader(stage, maxEnd);
    }
    
    syncHeights(stage);
}

function updateMonthsHeader(stage, totalDur) {
  let monthHeader = stage.querySelector(".gantt-months");

  if (!monthHeader) {
    monthHeader = document.createElement("div");
    monthHeader.className = "gantt-months";
    stage.querySelector(".gantt-wrapper").prepend(monthHeader);
  }

  monthHeader.innerHTML = "";

  const monthNames = [
    "янв",
    "фев",
    "мар",
    "апр",
    "май",
    "июн",
    "июл",
    "авг",
    "сен",
    "окт",
    "ноя",
    "дек",
  ];
  const now = new Date();

  const offsets = [...stage.querySelectorAll(".offset-field input")].map(
    (i) => parseFloat(i.value) || 0,
  );
  const firstOffset = Math.min(...offsets);
  const startDate = new Date(
    now.getFullYear(),
    now.getMonth() + Math.max(0, firstOffset),
    1,
  );

  const ganttInner = stage.querySelector(".gantt-inner");
  const ganttWidth = ganttInner ? ganttInner.offsetWidth : totalDur * 60;
  const visibleMonths = Math.min(
    Math.floor(ganttWidth / 60),
    Math.ceil(totalDur) + 2,
  );

  for (let i = 0; i < visibleMonths; i++) {
    const d = new Date(startDate.getFullYear(), startDate.getMonth() + i, 1);
    const div = document.createElement("div");
    div.className = "month-label";
    div.textContent = `${monthNames[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;
    div.style.left = i * 60 + 30 + "px";
    monthHeader.appendChild(div);
  }
}

function syncHeights(stage) {
  const substeps = stage.querySelectorAll(".substep");
  const tracks = stage.querySelectorAll(".gantt-track");

  substeps.forEach((substep, i) => {
    if (tracks[i]) {
      const height = substep.getBoundingClientRect().height;
      tracks[i].style.height = height + "px";
    }
  });
}

function updateCompletedCounter(stage) {
  const done = stage.querySelectorAll(".substep.done").length;
  const total = stage.querySelectorAll(".substep").length;
  const completedCounter = stage.querySelector("#completedCounter");
  const stageStatus = stage.querySelector(".stage-status");
  const stageTitle = stage.querySelector(".stage-title");

  if (done === total) {
    completedCounter.textContent = "✅ Этап полностью завершён!";
    completedCounter.classList.add("completed");
    stage.classList.add("completed");
    if (stageStatus) stageStatus.style.display = "inline-block";
    if (stageTitle) {
      stageTitle.style.textDecoration = "line-through";
      stageTitle.style.opacity = "0.6";
    }
  } else {
    completedCounter.textContent = `Выполнено шагов: ${done} из ${total}`;
    completedCounter.classList.remove("completed");
    stage.classList.remove("completed");
    if (stageStatus) stageStatus.style.display = "none";
    if (stageTitle) {
      stageTitle.style.textDecoration = "none";
      stageTitle.style.opacity = "1";
    }
  }
}

function setupInputHandlers(stage) {
  // Обработчики для полей длительности
  stage.querySelectorAll(".duration-field input").forEach((inp) => {
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        inp.value = parseFloat(inp.value.replace(",", ".")) || 0;
        updateTotal(stage);
        updateGantt(stage);
      }
    });
  });

  // Обработчики для полей смещения
  stage.querySelectorAll(".offset-field input").forEach((inp) => {
    inp.addEventListener("input", () => {
      inp.value = inp.value.replace(",", ".");
      updateGantt(stage);
      updateTotal(stage);
    });

    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        inp.value = parseFloat(inp.value.replace(",", ".")) || 0;
        updateGantt(stage);
      }
    });
  });

  // Блокировка перетаскивания при работе с input
  stage
    .querySelectorAll(".duration-field input, .offset-field input")
    .forEach((inp) => {
      inp.addEventListener("mousedown", () => {
        const sub = inp.closest(".substep");
        if (sub) sub.removeAttribute("draggable");
      });

      inp.addEventListener("mouseup", () => {
        const sub = inp.closest(".substep");
        if (sub) sub.setAttribute("draggable", "true");
      });

      inp.addEventListener("mouseleave", () => {
        const sub = inp.closest(".substep");
        if (sub && !sub.hasAttribute("draggable"))
          sub.setAttribute("draggable", "true");
      });
    });
}

function setupCheckboxHandlers(stage) {
  const checkboxes = stage.querySelectorAll(".checkbox-done input");
  const substeps = stage.querySelectorAll(".substep");

  checkboxes.forEach((box, i) => {
    box.onchange = () => {
      const substep = substeps[i];
      const durInput = substep.querySelector(".duration-field input");

      if (box.checked) {
        durInput._userValue = durInput.value;
        substep.classList.add("done");
        durInput.value = 0;
      } else {
        substep.classList.remove("done");
        if (durInput._userValue !== undefined && durInput._userValue !== null) {
          durInput.value = durInput._userValue;
        } else {
          const defs = JSON.parse(stage.dataset.defaults);
          if (substep.classList.contains("base")) {
            durInput.value = defs[i] || 1;
          }
        }
      }

      updateTotal(stage);
      updateGantt(stage);
      updateCompletedCounter(stage);
    };
  });
}

function setupEditableTitles(stage) {
  // Редактирование названия этапа
  const titleEl = stage.querySelector(".stage-title");
  if (titleEl && !titleEl.dataset.editable) {
    titleEl.dataset.editable = "true";
    titleEl.addEventListener("dblclick", () => editStageTitle(titleEl, stage));
  }

  // Редактирование названий подэтапов
  stage.querySelectorAll(".substep-title").forEach((title) => {
    if (title.dataset.editable) return;
    title.dataset.editable = "true";
    title.addEventListener("dblclick", () => editSubstepTitle(title, stage));
  });
}

function editStageTitle(titleEl, stage) {
  const oldText = titleEl.textContent.trim();
  const input = createEditableInput(oldText);

  titleEl.replaceWith(input);
  input.focus();
  input.select();

  const save = () => {
    const newTitle = document.createElement("span");
    newTitle.className = "stage-title";
    newTitle.textContent = input.value.trim() || oldText;
    newTitle.dataset.editable = "true";
    input.replaceWith(newTitle);
    newTitle.addEventListener("dblclick", () =>
      editStageTitle(newTitle, stage),
    );
  };

  setupInputSaveHandlers(input, save, oldText);
}

function editSubstepTitle(titleEl, stage) {
  const sub = titleEl.closest(".substep");
  sub.removeAttribute("draggable");

  const oldText = titleEl.textContent.trim();
  const input = createEditableInput(oldText);

  titleEl.replaceWith(input);
  input.focus();
  input.select();

  const save = () => {
    const newTitle = document.createElement("span");
    newTitle.className = "substep-title";
    newTitle.textContent = input.value.trim() || oldText;
    newTitle.dataset.editable = "true";
    input.replaceWith(newTitle);
    sub.setAttribute("draggable", "true");
    newTitle.addEventListener("dblclick", () =>
      editSubstepTitle(newTitle, stage),
    );
  };

  setupInputSaveHandlers(input, save, oldText);
}

function createEditableInput(value) {
  const input = document.createElement("input");
  input.type = "text";
  input.value = value;
  input.style.cssText = `
    width: 100%;
    font: inherit;
    color: inherit;
    background: transparent;
    border: 1px solid rgba(255,255,255,0.2);
    border-radius: 6px;
    padding: 3px 6px;
  `;
  return input;
}

function setupInputSaveHandlers(input, saveCallback, originalValue) {
  input.addEventListener("blur", saveCallback);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") input.blur();
    if (e.key === "Escape") {
      input.value = originalValue;
      input.blur();
    }
  });
}

function setupDragAndDrop(list) {
  let draggedItem = null;
  let placeholder = null;

  // Очищаем старые обработчики
  list.removeEventListener("dragstart", handleDragStart);
  list.removeEventListener("dragover", handleDragOver);
  list.removeEventListener("drop", handleDrop);
  list.removeEventListener("dragend", handleDragEnd);

  // Добавляем новые обработчики
  list.addEventListener("dragstart", handleDragStart);
  list.addEventListener("dragover", handleDragOver);
  list.addEventListener("drop", handleDrop);
  list.addEventListener("dragend", handleDragEnd);

  // Включаем drag для всех существующих подэтапов
  refreshDraggable(list);

  // Наблюдатель за изменениями для новых элементов
  const observer = new MutationObserver(() => {
    refreshDraggable(list);
  });

  observer.observe(list, { childList: true, subtree: true });

  // Функции обработчиков
  function handleDragStart(e) {
    if (
      e.target.tagName === "INPUT" ||
      e.target.closest(".duration-field") ||
      e.target.closest(".offset-field")
    ) {
      e.preventDefault();
      return;
    }

    const substep = e.target.closest(".substep");
    if (!substep) return;

    draggedItem = substep;
    draggedItem.classList.add("dragging");

    placeholder = document.createElement("div");
    placeholder.className = "substep placeholder";
    placeholder.style.height = draggedItem.offsetHeight + "px";
    list.insertBefore(placeholder, draggedItem.nextSibling);

    requestAnimationFrame(() => (draggedItem.style.display = "none"));
  }

  function handleDragOver(e) {
    e.preventDefault();
    const target = e.target.closest(".substep");
    if (!target || target === placeholder || target === draggedItem) return;

    const rect = target.getBoundingClientRect();
    const next = (e.clientY - rect.top) / rect.height > 0.5;
    list.insertBefore(placeholder, next ? target.nextSibling : target);
  }

  function handleDrop() {
    if (!placeholder || !draggedItem) return;

    list.insertBefore(draggedItem, placeholder);
    placeholder.remove();
    draggedItem.style.display = "";
    draggedItem.classList.remove("dragging");

    const stage = list.closest(".accordion-stage");
    if (stage) {
      updateGanttAfterReorder(stage);
    }

    // Сбрасываем переменные
    placeholder = null;
    draggedItem = null;
  }

  function handleDragEnd() {
    if (placeholder) placeholder.remove();
    if (draggedItem) {
      draggedItem.style.display = "";
      draggedItem.classList.remove("dragging");
    }
    placeholder = null;
    draggedItem = null;
  }
}

function refreshDraggable(list) {
  list.querySelectorAll(".substep").forEach((el) => {
    // Устанавливаем draggable только если не установлен
    if (!el.hasAttribute("draggable")) {
      el.setAttribute("draggable", "true");
    }
  });
}

// Обновленная функция updateGanttAfterReorder для корректной работы
function updateGanttAfterReorder(stage) {
  const list = stage.querySelector(".substeps-list");
  const ganttInner = stage.querySelector(".gantt-inner");

  if (!list || !ganttInner) return;

  const tracks = Array.from(ganttInner.querySelectorAll(".gantt-track"));
  const substeps = Array.from(list.querySelectorAll(".substep"));

  // Убедимся, что треки в правильном порядке
  const orderedTracks = substeps
    .map((sub) => {
      const id = sub.dataset.id;
      return tracks.find((track) => track.dataset.id === id);
    })
    .filter(Boolean);

  // Очищаем и пересобираем в правильном порядке
  ganttInner.innerHTML = "";
  orderedTracks.forEach((track) => ganttInner.appendChild(track));

  // Обновляем Gantt
  updateGantt(stage);
}

// ────────────────────────────────────────────────
//  Класс для управления этапами
// ────────────────────────────────────────────────

class StageManager {
  constructor(stageElement) {
    this.stage = stageElement;
    this.stageId = stageElement.querySelector(".substeps-list")?.dataset.stage;
    this.init();
  }

  init() {
    this.setupUndoStack();
    this.setupAccordion();
    this.setupAddSubstepForm();
    this.setupResetButton();
    this.setupEventHandlers();
    this.saveBaseHTML();

    updateTotal(this.stage);
    updateGantt(this.stage);
    updateCompletedCounter(this.stage);

    // Инициализируем drag & drop
    const list = this.stage.querySelector(".substeps-list");
    if (list) {
      setupDragAndDrop(list);
    }
  }

  setupUndoStack() {
    if (this.stageId && !undoStacks.has(this.stageId)) {
      undoStacks.set(this.stageId, []);
    }
  }

  setupAccordion() {
    const header = this.stage.querySelector(".accordion-header");
    const content = this.stage.querySelector(".accordion-content");

    if (header && content) {
      // Удаляем старые обработчики если они есть
      header._accordionHandler &&
        header.removeEventListener("click", header._accordionHandler);

      // Создаем новый обработчик
      const handler = () => {
        const isOpen = this.stage.classList.toggle("open");
        content.style.display = isOpen ? "block" : "none";

        if (isOpen) {
          updateGantt(this.stage);
          syncHeights(this.stage);
        }
      };

      // Сохраняем ссылку на обработчик для возможного удаления
      header._accordionHandler = handler;
      header.addEventListener("click", handler);
    }
  }

  setupAddSubstepForm() {
    const addBtn = this.stage.querySelector(".add-substep-btn");
    const form = this.stage.querySelector(".add-substep-form");
    const confirmBtn = form?.querySelector(".confirm-add-substep");
    const titleInput = form?.querySelector(".new-substep-title");
    const durInput = form?.querySelector(".new-substep-duration");

    if (!addBtn || !form) return;

    addBtn.addEventListener("click", () => {
      if (form.style.display === "flex") {
        form.style.display = "none";
        return;
      }

      form.style.display = "flex";
      titleInput?.focus();

      const handleEsc = (e) => {
        if (e.key === "Escape") {
          form.style.display = "none";
          document.removeEventListener("keydown", handleEsc);
          document.removeEventListener("click", handleClickOutside);
        }
      };

      const handleClickOutside = (e) => {
        if (!form.contains(e.target) && e.target !== addBtn) {
          form.style.display = "none";
          document.removeEventListener("keydown", handleEsc);
          document.removeEventListener("click", handleClickOutside);
        }
      };

      document.addEventListener("keydown", handleEsc);
      setTimeout(
        () => document.addEventListener("click", handleClickOutside),
        0,
      );
    });

    if (confirmBtn && titleInput && durInput) {
      confirmBtn.addEventListener("click", () =>
        this.addNewSubstep(titleInput, durInput, form),
      );
    }
  }

  addNewSubstep(titleInput, durInput, form) {
    const title = titleInput.value.trim();
    const dur = parseFloat(durInput.value.trim().replace(",", ".")) || 0;

    if (!title || dur <= 0) {
      alert("Введите корректные данные");
      return;
    }

    const newId = "1.custom" + Date.now();
    const substep = document.createElement("div");
    substep.className = "substep";
    substep.dataset.id = newId;
    substep.setAttribute("draggable", "true");

    substep.innerHTML = `
      <span class="substep-title-wrapper">
        <span class="delete-substep" title="Удалить подэтап">➖</span>
        <span class="substep-title">${title}</span>
      </span>
      <label class="checkbox-done"><input type="checkbox"><span>Выполнено</span></label>
      <div class="duration-field"><input type="text" value="${dur}"><span>мес.</span></div>
      <div class="offset-field"><input type="text" value="0"></div>
    `;

    const substepsList = this.stage.querySelector(".substeps-list");
    const addBtn = this.stage.querySelector(".add-substep-btn");
    const ganttInner = this.stage.querySelector(".gantt-inner");

    substepsList.insertBefore(substep, addBtn);

    const track = document.createElement("div");
    track.className = "gantt-track";
    track.dataset.id = newId;
    track.innerHTML = `<div class="gantt-bar"></div>`;
    ganttInner.appendChild(track);

    titleInput.value = "";
    durInput.value = "";
    form.style.display = "none";

    this.setupEventHandlers();

    updateTotal(this.stage);
    updateGantt(this.stage);
    updateCompletedCounter(this.stage);
  }

  setupResetButton() {
    const resetBtn = this.stage.querySelector(".reset-btn");
    if (!resetBtn) return;
    resetBtn.addEventListener("click", () => {
        const baseHTML = JSON.parse(this.stage.dataset.originalBaseHTML || "[]");
        const defs = JSON.parse(this.stage.dataset.defaults || "[]");
        // 🔹 Читаем сохраненные смещения (если есть)
        const offsets = JSON.parse(this.stage.dataset.offsets || "[]");
        
        const addBtn = this.stage.querySelector(".add-substep-btn");
        const substepsList = this.stage.querySelector(".substeps-list");
        const ganttInner = this.stage.querySelector(".gantt-inner");
        
        // Удалить все подэтапы
        substepsList.querySelectorAll(".substep").forEach((el) => el.remove());
        ganttInner.innerHTML = "";
        
        // Вставить базовые подэтапы заново
        baseHTML.forEach((html, i) => {
            const temp = document.createElement("div");
            temp.innerHTML = html;
            const substep = temp.firstElementChild;
            substep.classList.remove("done");
            substep.querySelector("input[type='checkbox']").checked = false;
            substep.querySelector(".duration-field input").value = defs[i] || 1;
            // 🔹 Восстанавливаем смещение из массива, а не ставим 0
            substep.querySelector(".offset-field input").value = offsets[i] !== undefined ? offsets[i] : 0;
            substepsList.insertBefore(substep, addBtn);
            
            const id = substep.dataset.id;
            const track = document.createElement("div");
            track.className = "gantt-track";
            track.dataset.id = id;
            track.innerHTML = `<div class="gantt-bar"></div>`;
            ganttInner.appendChild(track);
        });
        
        if (this.stageId) {
            undoStacks.set(this.stageId, []);
        }
        
        this.setupEventHandlers();
        updateTotal(this.stage);
        updateGantt(this.stage);
        updateCompletedCounter(this.stage);
        
        // Принудительное обновление отображения
        if (this.stage.classList.contains("open")) {
            const content = this.stage.querySelector(".accordion-content");
            if (content) {
                content.style.display = "block";
                setTimeout(() => {
                    syncHeights(this.stage);
                    updateGantt(this.stage);
                }, 10);
            }
        }
    });
}

  setupEventHandlers() {
    setupInputHandlers(this.stage);
    setupCheckboxHandlers(this.stage);
    setupEditableTitles(this.stage);
    this.setupDeleteSubstepHandler();
    this.setupCtrlZHandler();
  }

  setupDeleteSubstepHandler() {
    const substepsList = this.stage.querySelector(".substeps-list");
    const ganttInner = this.stage.querySelector(".gantt-inner");

    if (!substepsList) return;

    substepsList.addEventListener("click", (e) => {
      if (e.target.classList.contains("delete-substep")) {
        const substep = e.target.closest(".substep");
        const id = substep.dataset.id;
        const track = ganttInner.querySelector(`.gantt-track[data-id="${id}"]`);

        // Сохраняем для Ctrl+Z
        if (this.stageId) {
          const stack = undoStacks.get(this.stageId);
          stack.push({
            html: substep.outerHTML,
            id: id,
            isBase: substep.classList.contains("base"),
          });
        }

        substep.remove();
        if (track) track.remove();

        updateTotal(this.stage);
        updateGantt(this.stage);
        updateCompletedCounter(this.stage);
      }
    });
  }

  setupCtrlZHandler() {
    document.addEventListener("keydown", (e) => {
      if (e.ctrlKey && e.key.toLowerCase() === "z" && this.stageId) {
        const stack = undoStacks.get(this.stageId);
        if (!stack || stack.length === 0) return;

        const last = stack.pop();
        const substepsList = this.stage.querySelector(".substeps-list");
        const ganttInner = this.stage.querySelector(".gantt-inner");
        const addBtn = this.stage.querySelector(".add-substep-btn");

        const temp = document.createElement("div");
        temp.innerHTML = last.html;
        const restored = temp.firstElementChild;
        restored.querySelector(".offset-field input").value = 0;
        substepsList.insertBefore(restored, addBtn);

        const gantt = document.createElement("div");
        gantt.className = "gantt-track";
        gantt.dataset.id = last.id;
        gantt.innerHTML = `<div class="gantt-bar"></div>`;
        ganttInner.appendChild(gantt);

        this.setupEventHandlers();
        updateTotal(this.stage);
        updateGantt(this.stage);
        updateCompletedCounter(this.stage);
      }
    });
  }

  saveBaseHTML() {
    if (!this.stage.dataset.originalBaseHTML) {
      const baseSteps = [
        ...this.stage.querySelectorAll(".substeps-list .substep.base"),
      ];
      const baseHTML = baseSteps.map((el) => el.outerHTML);
      this.stage.dataset.originalBaseHTML = JSON.stringify(baseHTML);
    }
  }
}

// ────────────────────────────────────────────────
//  Функции для FAQ и модальных окон
// ────────────────────────────────────────────────

// Расширенная база знаний с тегами для фильтрации
const faqDatabase = [
    {
        question: "Как продлить лицензию?",
        answer: "Порядок действий: 1) Подготовить технический проект по 218 приказу МПР РФ и ПП РФ 2127 2) Получить от ЦКР-ТПИ Роснедра уведомление по внесению изменений в лицензию в ЛКН 3) Направить в ЦКР-ТПИ Роснедра письмо о продлении срока приостановки рассмотрения проектной документации 4) Составить заявку в Роснедра на внесение изменений в лицензию и собрать пакет документов согласно Приказу Минприроды 752, Роснедр 11. 5) Получить согласование Роснедр на внесение изменений и бланк изменения к лицензии. 6) Получить протокол утверждения технического проекта после внесения изменений.",
        tags: ["лицензия", "общий", "уголь", "руда", "опи"]
    },
    {
        question: "Что спрашивает Ростехнадзор при защите ПРГР для открытых горных работ?",
        answer: "Документы и проекты для защиты ПРГР: 1) Заявление на согласование ПРГР 2) Годовой план (схема) развития горных работ 3) Лицензия на пользование недрами 4) Технический проект разработки месторождения 5) Горноотводная документация 6) Документация по промышленной безопасности (свидетельства ОПО, декларация ПБ, ПЛА)",
        tags: ["уголь огр", "проект", "ростехнадзор"]
    },
    {
        question: "Как начать инженерную подготовку территории (ИПТ)?",
        answer: "Порядок действий: 1) Оформить права на земельный участок (аренда, сервитут, категория земель, ПЗЗ, ГПЗУ). 2) Провести инженерные изыскания (топосъёмка, геология, гидрогеология). 3) Разработать проект ИПТ — планировка, дренаж, дороги, временные сети, экология. 4) Пройти негосударственную экспертизу проектной документации. 5) Получить разрешение на строительство (РнС) для объектов ИПТ. 6) Выполнить подготовительные работы: расчистка, планировка, отсыпка, устройство дорог и сетей. 7) По завершении — оформить акты приёмки и (при необходимости) разрешение на ввод (РнВ).",
        tags: ["строительство", "проект", "общий"]
    },
    {
        question: "Как оформить горный отвод при открытой добыче угля?",
        answer: "Порядок действий: 1) Разработать проект горного отвода 2) Подать заявление через портал Госуслуг с комплектом документов 3) Дождаться рассмотрения и решения Ростехнадзора 4) Получить горноотводный акт",
        tags: ["уголь огр", "лицензия", "горный отвод"]
    },
    {
        question: "Как утвердить технический проект разработки угольного месторождения (открытым способом)?",
        answer: "Порядок действий: 1) Разработать технический проект по нормативным требованиям 218 приказа и ПП РФ 2127 2) Направить проект на согласование в Роснедра через ЛКН 3) Пройти рассмотрение проекта комиссией ЦКР-ТПИ Роснедр 4) Получить протокол об утверждении техпроекта",
        tags: ["уголь огр", "проект", "утверждение"]
    },
    {
        question: "Как зарегистрировать опасный производственный объект?",
        answer: "Порядок действий: 1) Идентифицировать объект и определить класс опасности 2) Подготовить базовый пакет документов для регистрации 3) Учесть дополнительные требования по безопасности (при необходимости) 4) Подать заявление и документы в Ростехнадзор в срок не позднее 10 рабочих дней с даты начала эксплуатации объекта 5) Получить свидетельство о регистрации ОПО",
        tags: ["эксплуатация", "ростехнадзор", "общий"]
    },
    {
        question: "Требуется ли прохождение экологической экспертизы при замене оборудования на эксплуатируемом предприятии ОГР?",
        answer: "Прохождение экологической экспертизы не потребуется, если новая техника являлась аналогом заменяемой и не увеличивает негативное воздействие на окружающую среду. Если же техника увеличивает негативное воздействие на окружающую среду, то потребуется прохождение экологической экспертизы, а также разработки проекта санитарно-защитной зоны и выполнение инженерных изысканий.",
        tags: ["заменить технику", "технику", "оборудование", "эксплуатация", "уголь огр"]
    },
    {
        question: "Требуется ли прохождение экологической экспертизы при уменьшении добычи шахты?",
        answer: "Нет, в данном случае прохождение экологической экспертизы не требуется.",
        tags: ["увеличить/уменьшить добычу", "эксплуатация", "уголь пгр"]
    }
];

// 🔹 Функция фильтрации FAQ на основе выбранных параметров
function filterFAQBySelection(kind, stage, question) {
  if (!kind || !stage || !question) {
    // Если ничего не выбрано, показываем случайные 5 вопросов
    return faqDatabase.sort(() => 0.5 - Math.random()).slice(0, 5);
  }

  // Нормализуем входные данные для поиска
  const kindLower = kind.toLowerCase();
  const stageLower = stage.toLowerCase();
  const questionLower = question.toLowerCase();

  // Ключевые слова для поиска по каждому критерию
  const kindTags = [kindLower];
  const stageTags = [stageLower];
  const questionTags = [questionLower];

  // Дополнительные ассоциации
  if (kindLower.includes("уголь") && kindLower.includes("огр")) {
  kindTags.push("уголь огр");
  }
  if (kindLower.includes("уголь") && kindLower.includes("пгр")) {
  kindTags.push("уголь пгр");
  }
  if (stageLower.includes("эксплуат")) {
  stageTags.push("эксплуатация");
  }
  if (questionLower.includes("техник")) {
  questionTags.push("оборудование");
  questionTags.push("заменить технику");
  }

  // Фильтруем вопросы - теперь требуется совпадение по ВСЕМ трём критериям
  const filtered = faqDatabase.filter(item => {
  const itemTags = item.tags || [];

  // 🔹 Проверяем каждый критерий отдельно
  const matchesKind = kindTags.some(tag =>
  itemTags.some(itemTag => itemTag.includes(tag) || tag.includes(itemTag))
  );

  const matchesStage = stageTags.some(tag =>
  itemTags.some(itemTag => itemTag.includes(tag) || tag.includes(itemTag))
  );

  const matchesQuestion = questionTags.some(tag =>
  itemTags.some(itemTag => itemTag.includes(tag) || tag.includes(itemTag))
  );

  // 🔹 Возвращаем только если ВСЕ три условия выполнены
  return matchesKind && matchesStage && matchesQuestion;
  });

  if (filtered.length === 0) {
  return [];
  }
  return filtered;
}

// 🔹 Основная функция настройки FAQ
function setupFAQ() {
    const faqListEl = document.getElementById("faqList");
    const searchInput = document.getElementById("faqSearch");
    if (!faqListEl) return;
    
    // Показываем случайные вопросы при загрузке
    let currentFaqs = faqDatabase.sort(() => 0.5 - Math.random()).slice(0, 5);
    renderFaq(currentFaqs);
    
    // Поиск
    searchInput.addEventListener("input", (e) => {
        const q = e.target.value.toLowerCase();
        const filtered = faqDatabase.filter(
            (item) =>
                item.question.toLowerCase().includes(q) ||
                item.answer.toLowerCase().includes(q)
        );
        renderFaq(q ? filtered : currentFaqs);
    });
    
    // 🔹 Слушаем изменения в селектах для авто-фильтрации
    const kindSelect = document.getElementById("kindSelect");
    const stageSelect = document.getElementById("stageSelect");
    const questionSelect = document.getElementById("questionSelect");
    
    [kindSelect, stageSelect, questionSelect].forEach(select => {
        if (select) {
            select.addEventListener("change", () => {
                updateFAQFromSelection();
            });
        }
    });
    
    function renderFaq(list) {
    faqListEl.innerHTML = "";
    // 🔹 Обработка пустого списка
    if (list.length === 0) {
        faqListEl.innerHTML = "<div style='color:#888; padding: 20px; text-align: center;'>Ничего не найдено</div>";
        return;
    }
    list.forEach((item) => {
        const div = document.createElement("div");
        div.className = "faq-item";
        div.innerHTML = `
            <div class="faq-question">${item.question}</div>
            <div class="faq-answer">${item.answer}</div>
        `;
        div.addEventListener("click", () => div.classList.toggle("open"));
        faqListEl.appendChild(div);
    });
}
    
    // 🔹 Функция обновления FAQ при изменении selections
    window.updateFAQFromSelection = function() {
        const kind = document.getElementById("kindSelect")?.value;
        const stage = document.getElementById("stageSelect")?.value;
        const question = document.getElementById("questionSelect")?.value;
        
        if (kind && kind !== "Выберите вид" &&
            stage && stage !== "Выберите стадию" &&
            question && question !== "Выберите вопрос") {
            currentFaqs = filterFAQBySelection(kind, stage, question);
            renderFaq(currentFaqs);
        }
    };
}

function setupDiscussModal() {
  const discussModal = document.getElementById("discussModal");
  const discussBtn = document.querySelector(".discuss-gip");

  if (discussBtn && discussModal) {
    discussBtn.addEventListener("click", () => {
      discussModal.style.display = "flex";
      document.body.style.overflow = "hidden";
    });
  }

  if (discussModal) {
    discussModal.addEventListener("click", (e) => {
      if (
        e.target.classList.contains("cancel-btn") ||
        e.target === discussModal
      ) {
        discussModal.style.display = "none";
        document.body.style.overflow = "";
      }
    });

    discussModal.querySelector(".save-btn")?.addEventListener("click", () => {
      const name = document.getElementById("discussName").value.trim();
      const company = document.getElementById("discussCompany").value.trim();
      const email = document.getElementById("discussEmail").value.trim();
      const comment = document.getElementById("discussComment").value.trim();

      if (!name || !company || !email || !comment) {
        alert("Пожалуйста, заполните все поля формы.");
        return;
      }

      alert("✅ Сообщение отправлено ГИПу!");
      discussModal.style.display = "none";
      document.body.style.overflow = "";
    });
  }
}

function setupTabSwitching() {
  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".tab-btn");
    if (!btn) return;

    const panel = btn.closest(".survey-panel");
    const allBtns = panel.querySelectorAll(".tab-btn");
    const allTabs = panel.querySelectorAll(".tab-content");

    allBtns.forEach((b) => b.classList.remove("active"));
    allTabs.forEach((tab) => tab.classList.remove("active"));

    btn.classList.add("active");
    const tabId = "tab-" + btn.dataset.tab;
    const activeTab = panel.querySelector("#" + tabId);
    if (activeTab) activeTab.classList.add("active");

    // показываем кнопку "Добавить вопрос" только в режиме ГИПа
    const addBtn = document.getElementById("addFaqBtn");
    if (addBtn) {
      addBtn.style.display = btn.dataset.tab === "gip" ? "block" : "none";
    }
  });
}

function setupFaqModal() {
  const faqModal = document.createElement("div");
  faqModal.className = "modal";
  faqModal.innerHTML = `
    <div class="modal-content">
      <h4>Добавить новый вопрос</h4>
      <label>Вопрос:
        <input type="text" id="newQuestion" placeholder="Введите вопрос">
      </label>
      <label>Ответ:
        <textarea id="newAnswer" placeholder="Введите ответ"></textarea>
      </label>
      <div class="btn-row">
        <button class="cancel-btn">Отмена</button>
        <button class="save-btn">Сохранить</button>
      </div>
    </div>
  `;
  document.body.appendChild(faqModal);

  const addFaqBtn = document.getElementById("addFaqBtn");
  const cancelBtn = faqModal.querySelector(".cancel-btn");
  const saveBtn = faqModal.querySelector(".save-btn");

  if (addFaqBtn) {
    addFaqBtn.addEventListener("click", () => {
      faqModal.style.display = "flex";
    });
  }

  if (cancelBtn) {
    cancelBtn.addEventListener("click", () => {
      faqModal.style.display = "none";
    });
  }

  // Данные FAQ должны быть доступны глобально или переданы
  const data = []; // Здесь должны быть данные FAQ
  if (saveBtn) {
    saveBtn.addEventListener("click", () => {
      const q = document.getElementById("newQuestion")?.value.trim();
      const a = document.getElementById("newAnswer")?.value.trim();
      if (!q || !a) return alert("Введите и вопрос, и ответ");

      // Здесь должна быть логика добавления в data и рендеринга
      // data.unshift({ question: q, answer: a });
      // renderFaq(data.slice(0, 5));

      faqModal.style.display = "none";
      document.getElementById("newQuestion").value = "";
      document.getElementById("newAnswer").value = "";
    });
  }
}

// ────────────────────────────────────────────────
//  Функции для PDF экспорта
// ────────────────────────────────────────────────

async function setupPDFExport() {
  document.querySelectorAll(".download-pdf").forEach((btn) => {
    // Клонируем элемент, чтобы сбросить все старые обработчики событий
    const newBtn = btn.cloneNode(true);
    btn.parentNode.replaceChild(newBtn, btn);

    // Вешаем новый обработчик уже на чистый элемент
    newBtn.addEventListener("click", async () => {
      try {
        await loadCyrillicFont();
        await generatePDFWithCanvas(newBtn);
      } catch (error) {
        console.error("Error generating PDF:", error);
      }
    });
  });
}

// Загрузка кириллического шрифта
let fontLoaded = false;
async function loadCyrillicFont() {
  if (fontLoaded) return;

  const { jsPDF } = window.jspdf;

  // Проверяем, не загружен ли уже шрифт
  if (jsPDF.API.__fontMetrics && jsPDF.API.__fontMetrics.DejaVuSans) {
    fontLoaded = true;
    return;
  }

  // Base64 шрифта Noto Sans (поддерживает кириллицу)
  // Это урезанная версия шрифта для экономии места
  const fontBase64 = `AAEAAAAQAQAABAAARkZUTYr0kmsAAAb4AAAAGEdERUYAKAAKAAAHGAAAACBPUy8yLzNvNwAAAWgAAABgY21hcHsaAagAAAHoAAABQmdhc3D//wADAAAG8AAAAAhnbHlmHxyWggAAApAAAAHkaGVhZA2oV3wAAADQAAAANmhoZWEG9gMUAAABFAAAACRobXR4F3QAAAAAASwAAAAQbG9jYQA4AFwAAAKQAAAABm1heHAEIAJwAAABOAAAACBuYW1l5CDT5gAABTgAAAFmcG9zdCgF7JwAAAYkAAAAIAABAAAAAQAA6f8vgl8PPPUAAwQAAAAAANqwhIoAAAAA2rCEigAAAAAD/gP+AAEAAAAAAAAAAAAAAAAAAAABAAEAAAAAAAEAAAUJ/7AAFQAAAAAAAgAAAAAAAAAAAAAAAAAAAAEAAQAAAAEAAHicY2BkYGBgYDRkYGBgA8kX0UD0/WE0bBmQASiAA2EBAQABAAAJAAAA4QABAAAAAABOAAEAAAAAAAAAAAD6AAAAAgAAAAQAAgAAAAAD/gABAAAAAQAAAAEAAAABAAEAAQAAAAEAAgADAAQABQAGAAcACAAJAAoACwAMAA0ADgAPABAAEQASABMAFAAVABYAFwAYABkAGgAbABwAHQAeAB8AIAAhACIAIwAkACUAJgAnACgAKQAqACsALAAtAC4ALwAwADEAMgAzADQANQA2ADcAOAA5ADoAOwA8AD0APgA/AEAAQQBCAEMARABFAEYARwBIAEkASgBLAEwATQBOAE8AUABRAFIAUwBUAFUAVgBXAFgAWQBaAFsAXABdAF4AXwBgAGEAYgBjAGQAZQBmAGcAaABpAGoAawBsAG0AbgBvAHAAcQByAHMAdAB1AHYAdwB4AHkAegB7AHwAfQB+AH8AgACBAIIAgwCEAIUAhgCHAIgAiQCKAIsAjACNAI4AjwCQAJEAkgCTAJQAlQCWAJcAmACZAJoAmwCcAJ0AngCfAKAAoQCiAKMApAClAKYApwCoAKkAqgCrAKwArQCuAK8AsACxALIAswC0ALUAtgC3ALgAuQC6ALsAvAC9AL4AvwDAAMEAwgDDAMQAxQDGAMcAyADJAMoAywDMAM0AzgDPANAA0QDSANMA1ADVANYA1wDYANkA2gDbANwA3QDeAN8A4ADhAOIA4wDkAOUA5gDnAOgA6QDqAOsA7ADtAO4A7wDwAPEA8gDzAPQA9QD2APcA+AD5APoA+wD8AP0A/gD/AQABAQECAQMBBAEFAQYBBwEIAQkBCgELAQwBDQEOAQ8BEAERARIBEwEUARUBFgEXARgBGQEaARsBHAEdAR4BHwEgASEBIgEjASQBJQEmAScBKAEpASoBKwEsAS0BLgEvATABMQEyATMBNQE2ATcBOAE5AToBOwE8AT0BPgE/AUABQQFCAUMBRAFFAUYBRwFIAUkBSgFLAUwBTQFOAU8BUAFRAVIBUwFUAVUBVgFXAVgBWQFaAVsBXAFdAV4BXwFgAWEBYgFjAWQBZQFmAWcBaAFpAWoBawFsAW0BbgFvAXABcQFyAXMBdAF1AXYBdwF4AXkBegF7AXwBfQF+AX8BgAGBAYIBgwGEAYUBhgGHAYgBiQGKAYsBjAGNAY4BjwGQAZEBkgGTAZQBlQGWAZcBmAGZAZoBmwGcAZ0BngGfAaABoQGiAaMBpAGlAaYBpwGoAakBqgGrAawBrQGuAa8BsAGxAbIBswG0AbUBtgG3AbgBuQG6AbsBvAG9Ab4BvwHAAcEBwgHDAcQBxQHGAccByAHJAcoBywHMAc0BzgHPAdAB0QHSAdMB1AHVAdYB1wHYAdkB2gHbAdwB3QHeAd8B4AHhAeIB4wHkAeUB5gHnAegB6QHqAesB7AHtAe4B7wHwAfEB8gHzAfQB9QH2AfcB+AH5AfoB+wH8Af0B/gH/AgACAQICAgMCBAIFAgYCBwIIAgkCCgILAgwCDQIOAg8CEAIRAhICEwIUAhUCFgIXAhgCGQIaAhsCHAIdAh4CHwIgAiECIgIjAiQCJQImAicCKAIpAioCKwIsAi0CLgIvAjACMQIyAjMCNAI1AjYCNwI4AjkCOgI7AjwCPQI+Aj8CQAJBAkICQwJEAkUCRgJHAkgCSQJKAksCTAJNAk4CTwJQAlECUgJTAlQCVQJWAlcCWAJZAloCWwJcAl0CXgJfAmACYQJiAmMCZAJlAmYCZwJoAmkCagJrAmwCbQJuAm8CcAJxAnICcwJ0AnUCdgJ3AngCeQJ6AnsCfAJ9An4CfwKAAoECggKDAoQChQKGAocCiAKJAooCiwKMAo0CjgKPApACkQKSApMClAKVApYClwKYApkCmgKbApwCnQKeAp8CoAKhAqICowKkAqUCpgKnAqgCqQKqAqsCrAKtAq4CrwKwArECsgKzArQCtQK2ArcCuAK5AroCuwK8Ar0CvgK/AsACwQLCAsMCxALFAsYCxwLIA`;

  try {
    // Добавляем шрифт в jsPDF
    jsPDF.API.events.push([
      "addFonts",
      function () {
        this.addFileToVFS("NotoSans.ttf", fontBase64);
        this.addFont("NotoSans.ttf", "NotoSans", "normal");
        this.addFont("NotoSans.ttf", "NotoSans", "bold");
        this.addFont("NotoSans.ttf", "NotoSans", "italic");
        this.addFont("NotoSans.ttf", "NotoSans", "bolditalic");
      },
    ]);

    console.log("Кириллический шрифт успешно загружен");
    fontLoaded = true;
  } catch (error) {
    console.error("Ошибка при загрузке шрифта:", error);
    throw error;
  }
}

// Альтернативный метод через Canvas (гарантированно работает)
async function generatePDFWithCanvas(btn) {
    try {
        const stage = btn.closest(".accordion-stage");
        const title = stage.querySelector(".stage-title")?.textContent.trim() || "Дорожная карта";
        const includeCompleted = stage.querySelector("#includeCompleted")?.checked;

        // Создаем HTML для экспорта
        const exportDiv = document.createElement("div");
        exportDiv.style.cssText = `
            position: absolute;
            left: -10000px;
            top: 0;
            width: 1200px;
            background: white;
            color: black !important;
            padding: 30px;
            font-family: Arial, Helvetica, sans-serif !important;
            font-size: 14px;
            box-sizing: border-box;
        `;

        // 1. ПОДГОТОВКА ДАННЫХ
        const substeps = [...stage.querySelectorAll(".substep")];
        const validSubsteps = substeps.filter((s) => includeCompleted || !s.classList.contains("done"));
        
        let currentTimeCursor = 0; // Глобальный счетчик времени (месяцев)
        let maxEnd = 0;            // Самый дальний конец задачи для ширины шкалы
        const rowTimings = [];     // Массив для хранения начала и конца каждого этапа

        validSubsteps.forEach((s) => {
            const dur = parseFloat(s.querySelector(".duration-field input")?.value || 0);
            const offset = parseFloat(s.querySelector(".offset-field input")?.value || 0);
            
            // 🔹 ЛОГИКА ИСПРАВЛЕНИЯ: Полное соответствие updateGantt
            const start = currentTimeCursor + offset;
            const end = start + dur;
            
            // Сохраняем расчетное время для этой строки
            rowTimings.push({ start, end });
            
            // Сдвигаем курсор только если offset >= 0 ИЛИ если задача выступает дальше текущего курсора
            if (offset >= 0) {
                currentTimeCursor = end;
            } else {
                // При отрицательном смещении (нахлест) курсор сдвигается только если задача "вылезает" за пределы
                if (end > currentTimeCursor) {
                    currentTimeCursor = end;
                }
            }
            
            if (end > maxEnd) maxEnd = end;
        });

        const totalMonths = Math.ceil(maxEnd); // 🔹 Используем maxEnd, а не currentTimeCursor

        // 2. ГЕНЕРАЦИЯ HTML
        let html = `
            <div style="margin-bottom: 30px;">
                <h1 style="color: black; margin: 0 0 10px 0; font-size: 24px; font-weight: bold;">ДОРОЖНАЯ КАРТА</h1>
                <h2 style="color: black; margin: 0; font-size: 18px;">${title}</h2>
            </div>
            <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 12px;">
                <thead>
                    <tr style="background: #e00078; color: white;">
                        <th style="border: 1px solid #ddd; padding: 10px; text-align: left;">Подэтап</th>
                        ${includeCompleted ? '<th style="border: 1px solid #ddd; padding: 10px; text-align: center; width: 60px;">Статус</th>' : ""}
                        <th style="border: 1px solid #ddd; padding: 10px; text-align: center; width: 80px;">Срок (мес.)</th>
                        
        `;

        // Добавляем месяцы в заголовок
        const now = new Date();
        const monthNames = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
        
        // 🔹 Отображаем месяцы от 0 до maxEnd
        for (let i = 0; i < Math.min(totalMonths, 24); i++) {
            const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
            html += `<th style="border: 1px solid #ddd; padding: 5px; text-align: center; width: 30px; font-size: 10px;">${monthNames[d.getMonth()]} ${String(d.getFullYear()).slice(2)}</th>`;
        }
        html += `</tr></thead><tbody>`;

        // 3. ОТРИСОВКА СТРОК
        validSubsteps.forEach((s, index) => {
            const name = s.querySelector(".substep-title")?.textContent.trim() || "";
            const done = s.classList.contains("done") ? "✓" : "";
            const dur = parseFloat(s.querySelector(".duration-field input")?.value || 0);
            const offset = parseFloat(s.querySelector(".offset-field input")?.value || 0);
            
            // Берем рассчитанное время из массива rowTimings
            const timing = rowTimings[index];
            
            html += `
                <tr style="${s.classList.contains("done") ? "background: #f0f0f0;" : ""}">
                    <td style="border: 1px solid #ddd; padding: 10px;">${name}</td>
                    ${includeCompleted ? `<td style="border: 1px solid #ddd; padding: 10px; text-align: center;">${done}</td>` : ""}
                    <td style="border: 1px solid #ddd; padding: 10px; text-align: center;">${dur}</td>
                    
            `;

            // Ячейки месяцев
            for (let i = 0; i < Math.min(totalMonths, 24); i++) {
                // 🔹 Проверяем, попадает ли текущий месяц (i) в диапазон этапа (timing.start ... timing.end)
                // Используем Math.floor для start, чтобы корректно отображать доли месяцев
                const cellContent = (i >= Math.floor(timing.start) && i < Math.ceil(timing.end)) ? "■" : "";
                html += `<td style="border: 1px solid #ddd; padding: 5px; text-align: center;">${cellContent}</td>`;
            }
            html += `</tr>`;
        });

        html += `
            </tbody>
            </table>
            <div style="margin-top: 20px; padding: 15px; background: #f5f5f5; border: 1px solid #ddd;">
                <div style="font-weight: bold;">Всего этапов: ${validSubsteps.length}</div>
                <div>Общий срок: ${totalMonths} месяцев</div>
            </div>
            <div style="margin-top: 20px; font-size: 11px; color: #666;">
                Сгенерировано: ${new Date().toLocaleDateString("ru-RU")} ${new Date().toLocaleTimeString("ru-RU")}
            </div>
        `;

        exportDiv.innerHTML = html;
        document.body.appendChild(exportDiv);

        // Конвертируем в canvas
        const canvas = await html2canvas(exportDiv, {
            scale: 2,
            backgroundColor: "#ffffff",
            useCORS: true,
            logging: false,
        });

        // Создаем PDF
        const { jsPDF } = window.jspdf;
        const imgWidth = 297; // A4 ширина в мм
        const imgHeight = (canvas.height * imgWidth) / canvas.width;
        const pdf = new jsPDF({
            orientation: imgHeight > 210 ? "portrait" : "landscape",
            unit: "mm",
            format: "a4",
        });
        const imgData = canvas.toDataURL("image/png");
        pdf.addImage(imgData, "PNG", 0, 0, imgWidth, imgHeight);
        document.body.removeChild(exportDiv);
        const fileName = title.replace(/[^\wа-яА-ЯёЁ\s-]/gi, "_").trim() + ".pdf";
        pdf.save(fileName);
    } catch (error) {
        console.error("Canvas PDF error:", error);
        throw error;
    }
}

// Инициализация при загрузке
document.addEventListener("DOMContentLoaded", () => {
  setupPDFExport();
});

// ────────────────────────────────────────────────
//  Функция для построения дорожной карты
// ────────────────────────────────────────────────

function setupBuildRoadmap() {
    const buildButton = document.querySelector(".build-roadmap");
    if (!buildButton) return;
    buildButton.addEventListener("click", () => {
        const userTab = document.getElementById("tab-user");
        if (!userTab || !userTab.classList.contains("active")) {
            alert("Перейдите во вкладку «Режим недропользователя»");
            return;
        }
        const kind = document.getElementById("kindSelect")?.value;
        const stageSelect = document.getElementById("stageSelect")?.value;
        const question = document.getElementById("questionSelect")?.value;
        if (
            !kind ||
            kind === "Выберите вид" ||
            !stageSelect ||
            stageSelect === "Выберите стадию" ||
            !question ||
            question === "Выберите вопрос"
        ) {
            alert("Пожалуйста, заполните все три поля");
            return;
        }
        
        // 🔹 Обновляем FAQ перед построением карты
        if (window.updateFAQFromSelection) {
            window.updateFAQFromSelection();
        }
        
        // Проверяем нужную комбинацию
        if (
            kind === "Уголь ОГР" &&
            stageSelect === "Эксплуатируется предприятие" &&
            question === "Заменить технику"
        ) {
            const firstStage = document.querySelector(".accordion-stage");
            if (!firstStage) {
                alert("Не найден блок дорожной карты");
                return;
            }
            rebuildStageForCoalOGR(firstStage);
        }
        else if (
            kind === "Уголь ПГР" &&
            stageSelect === "Эксплуатируется предприятие" &&
            question === "Увеличить/уменьшить добычу"
        ) {
            const firstStage = document.querySelector(".accordion-stage");
            if (!firstStage) {
                alert("Не найден блок дорожной карты");
                return;
            }
            rebuildStageForCoalPGR(firstStage);
        }
        else {
            alert("Дорожная карта не доступна");
        }
    });
}

// Замена техники для ОГР
function rebuildStageForCoalOGR(stage) {
    const content = stage.querySelector(".accordion-content");
    const substepsList = stage.querySelector(".substeps-list");
    const ganttInner = stage.querySelector(".gantt-inner");
    if (!substepsList || !ganttInner) return;

    // 1. Меняем заголовок
    const titleElement = stage.querySelector(".stage-title");
    if (titleElement) titleElement.textContent = "Замена оборудования для ОГР";

    // 2. Находим кнопку и форму ДО очистки
    const oldAddBtn = substepsList.querySelector(".add-substep-btn");
    const oldForm = substepsList.querySelector(".add-substep-form");

    // 3. Очищаем только подэтапы
    substepsList.querySelectorAll(".substep").forEach(el => el.remove());
    ganttInner.innerHTML = "";

    // 🔹 ИСПРАВЛЕНИЕ: Заменяем кнопку и форму на новые (клоны)
    let addBtn = oldAddBtn;
    let form = oldForm;
    if (oldAddBtn) {
        addBtn = oldAddBtn.cloneNode(true);
        oldAddBtn.parentNode.replaceChild(addBtn, oldAddBtn);
    }
    if (oldForm) {
        form = oldForm.cloneNode(true);
        form.style.display = "none";
        form.querySelectorAll("input").forEach(i => i.value = "");
        oldForm.parentNode.replaceChild(form, oldForm);
    }

    // 4. Обновляем данные (с поддержкой смещений)
    const durations = [1, 0.5];
    const offsets = [0, 0]; // 🔹 Массив смещений
    
    stage.dataset.defaults = JSON.stringify(durations);
    stage.dataset.offsets = JSON.stringify(offsets); // 🔹 Сохраняем смещения

    const newActions = [
        { id: "1", title: "Техническое перевооружение", duration: durations[0], offset: offsets[0] },
        { id: "2", title: "Экспертиза промышленной безопасности", duration: durations[1], offset: offsets[1] }
    ];

    // 5. Добавляем подэтапы
    newActions.forEach((action, index) => {
        const substep = document.createElement("div");
        substep.className = "substep base";
        substep.dataset.id = action.id;
        substep.dataset.prev = index > 0 ? newActions[index - 1].id : "";
        substep.setAttribute("draggable", "true");
        substep.innerHTML = `
        <span class="substep-title-wrapper">
        <span class="delete-substep" title="Удалить подэтап">➖</span>
        <span class="substep-title">${action.title}</span>
        </span>
        <label class="checkbox-done"><input type="checkbox"><span>Выполнено</span></label>
        <div class="duration-field"><input type="text" value="${action.duration}"><span>мес.</span></div>
        <div class="offset-field"><input type="text" value="${action.offset}"></div>
        `;
        if (addBtn) {
            addBtn.insertAdjacentElement("beforebegin", substep);
        } else {
            substepsList.appendChild(substep);
        }
        const track = document.createElement("div");
        track.className = "gantt-track";
        track.dataset.id = action.id;
        track.innerHTML = `<div class="gantt-bar"></div>`;
        ganttInner.appendChild(track);
    });

    // 6. Сохраняем базовый HTML
    const baseSteps = [...substepsList.querySelectorAll(".substep.base")];
    stage.dataset.originalBaseHTML = JSON.stringify(baseSteps.map(el => el.outerHTML));

    // 7. Пересоздаем менеджер
    if (stage._manager) {
        const header = stage.querySelector(".accordion-header");
        if (header) {
            const newHeader = header.cloneNode(true);
            header.parentNode.replaceChild(newHeader, header);
        }
    }
    stage._manager = new StageManager(stage);

    // 8. Открываем и обновляем
    stage.classList.add("open");
    if (content) content.style.display = "block";
    
    // 🔹 ИСПРАВЛЕНИЕ: Принудительная синхронизация
    syncHeights(stage);
    updateTotal(stage);
    updateGantt(stage);
    updateCompletedCounter(stage);
    
    setTimeout(() => {
        syncHeights(stage);
        updateGantt(stage);
    }, 50);
    
    stage.scrollIntoView({ behavior: "smooth", block: "start" });
}

//  Диаграмма ганта для увеличения добычи на ПГР
function rebuildStageForCoalPGR(stage) {
    const content = stage.querySelector(".accordion-content");
    const substepsList = stage.querySelector(".substeps-list");
    const ganttInner = stage.querySelector(".gantt-inner");
    if (!substepsList || !ganttInner) return;

    // 1. Меняем заголовок
    const titleElement = stage.querySelector(".stage-title");
    if (titleElement) titleElement.textContent = "Увеличить/уменьшить добычу для ПГР";

    // 2. Находим кнопку и форму ДО очистки
    const oldAddBtn = substepsList.querySelector(".add-substep-btn");
    const oldForm = substepsList.querySelector(".add-substep-form");

    // 3. Очищаем только подэтапы
    substepsList.querySelectorAll(".substep").forEach(el => el.remove());
    ganttInner.innerHTML = "";

    // 🔹 ИСПРАВЛЕНИЕ: Заменяем кнопку и форму на новые (клоны)
    let addBtn = oldAddBtn;
    let form = oldForm;
    if (oldAddBtn) {
        addBtn = oldAddBtn.cloneNode(true);
        oldAddBtn.parentNode.replaceChild(addBtn, oldAddBtn);
    }
    if (oldForm) {
        form = oldForm.cloneNode(true);
        form.style.display = "none";
        form.querySelectorAll("input").forEach(i => i.value = "");
        oldForm.parentNode.replaceChild(form, oldForm);
    }

    // 4. Обновляем данные (сохраняем отрицательный оффсет для 5 шага)
    const durations = [3, 3, 1, 0.5, 3, 2];
    const offsets = [0, 0, 0, 0, -7.5, -4.5]; // 🔹 Массив смещений

    stage.dataset.defaults = JSON.stringify(durations);
    stage.dataset.offsets = JSON.stringify(offsets); // 🔹 Сохраняем смещения

    const newActions = [
        { id: "1", title: "Технический проект", duration: durations[0], offset: offsets[0] },
        { id: "2", title: "Экологическая экспертиза", duration: durations[1], offset: offsets[1] },
        { id: "3", title: "ЦКР-ТПИ Роснедра", duration: durations[2], offset: offsets[2] },
        { id: "4", title: "Экспертиза промышленной безопасности", duration: durations[3], offset: offsets[3] },
        { id: "5", title: "Проектная догументация (внесение изменений)", duration: durations[4], offset: offsets[4] },
        { id: "6", title: "Главгосэкспертиза (сопровождение)", duration: durations[5], offset: offsets[5] }
    ];

    // 5. Добавляем подэтапы
    newActions.forEach((action, index) => {
        const substep = document.createElement("div");
        substep.className = "substep base";
        substep.dataset.id = action.id;
        substep.dataset.prev = index > 0 ? newActions[index - 1].id : "";
        substep.setAttribute("draggable", "true");
        substep.innerHTML = `
        <span class="substep-title-wrapper">
        <span class="delete-substep" title="Удалить подэтап">➖</span>
        <span class="substep-title">${action.title}</span>
        </span>
        <label class="checkbox-done"><input type="checkbox"><span>Выполнено</span></label>
        <div class="duration-field"><input type="text" value="${action.duration}"><span>мес.</span></div>
        <div class="offset-field"><input type="text" value="${action.offset}"></div>
        `;
        if (addBtn) {
            addBtn.insertAdjacentElement("beforebegin", substep);
        } else {
            substepsList.appendChild(substep);
        }
        const track = document.createElement("div");
        track.className = "gantt-track";
        track.dataset.id = action.id;
        track.innerHTML = `<div class="gantt-bar"></div>`;
        ganttInner.appendChild(track);
    });

    // 6. Сохраняем базовый HTML
    const baseSteps = [...substepsList.querySelectorAll(".substep.base")];
    stage.dataset.originalBaseHTML = JSON.stringify(baseSteps.map(el => el.outerHTML));

    // 7. Пересоздаем менеджер
    if (stage._manager) {
        const header = stage.querySelector(".accordion-header");
        if (header) {
            const newHeader = header.cloneNode(true);
            header.parentNode.replaceChild(newHeader, header);
        }
    }
    stage._manager = new StageManager(stage);

    // 8. Открываем и обновляем
    stage.classList.add("open");
    if (content) content.style.display = "block";
    
    // 🔹 ИСПРАВЛЕНИЕ: Явный вызов syncHeights перед updateGantt
    syncHeights(stage);
    updateTotal(stage);
    updateGantt(stage);
    updateCompletedCounter(stage);
    
    // Прокрутка и повторный вызов для гарантии отрисовки
    stage.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(() => {
        syncHeights(stage);
        updateGantt(stage);
    }, 50);
}


// ────────────────────────────────────────────────
//  Инициализация при загрузке
// ────────────────────────────────────────────────

document.addEventListener("DOMContentLoaded", () => {
  // Предварительная загрузка шрифта для PDF
  loadDejaVuOnce().catch(console.error);

  // Инициализация всех этапов
  document.querySelectorAll(".accordion-stage").forEach((stage) => {
    stage._manager = new StageManager(stage);
  });

  // Настройка остальных компонентов
  setupFAQ();
  setupDiscussModal();
  setupTabSwitching();
  setupFaqModal();
  setupPDFExport();
  setupBuildRoadmap();

  // Глобальные зависимости (если нужны)
  // applyGlobalDependencies();
});

// Экспорт функций для глобального доступа (если нужно)
window.StageManager = StageManager;
window.updateGantt = updateGantt;
window.updateTotal = updateTotal;
window.syncHeights = syncHeights;
