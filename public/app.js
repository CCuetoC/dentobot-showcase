import { formatMoney, parsePrecioInput } from "./money.js?v=__DENTOBOT_ASSET_VERSION__";
import { fetchWithTimeout } from "./request.js?v=__DENTOBOT_ASSET_VERSION__";
import { formatLimaDate, formatLimaMonthStart } from "./date-utils.js?v=__DENTOBOT_ASSET_VERSION__";

(() => {
  const telegram = window.Telegram?.WebApp;
  const applyTelegramTheme = () => {
    document.documentElement.classList.toggle("telegram-mini-app", Boolean(telegram));
    const prefersDark = telegram?.colorScheme
      ? telegram.colorScheme === "dark"
      : window.matchMedia?.("(prefers-color-scheme: dark)").matches;
    document.documentElement.dataset.theme = prefersDark ? "dark" : "light";
    const themeColor = prefersDark ? "#101c2b" : "#f5f8fc";
    if (/^#[\da-f]{6}$/i.test(themeColor || "")) {
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", themeColor);
    }
  };
  applyTelegramTheme();
  telegram?.onEvent?.("themeChanged", applyTelegramTheme);
  window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", applyTelegramTheme);
  const setPointerModality = () => document.documentElement.classList.add("pointer-modality");
  const setKeyboardModality = (event) => {
    if (["Tab", "Enter", " ", "Escape", "Home", "End", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) {
      document.documentElement.classList.remove("pointer-modality");
    }
  };
  document.addEventListener("pointerdown", setPointerModality, true);
  document.addEventListener("keydown", setKeyboardModality, true);
  const catalogApiUrl = window.DENTOBOT_API_URL;
  const catalogNotice = document.querySelector("#catalog-notice");
  const catalogOperationalContent = document.querySelector("#catalog-operational-content");
  let catalogNoticeTimer = null;
  const setCatalogOperationalState = (available) => {
    catalogOperationalContent?.toggleAttribute("hidden", !available);
  };
  const clearCatalogNotice = () => {
    if (catalogNoticeTimer) clearTimeout(catalogNoticeTimer);
    catalogNoticeTimer = null;
    if (!catalogNotice) return;
    catalogNotice.replaceChildren();
    catalogNotice.hidden = true;
  };
  const setCatalogNotice = (message, {
    title = "Aviso del panel",
    tone = "error",
    retry = null,
    temporary = false,
    duration = 4000,
  } = {}) => {
    if (!catalogNotice) return;
    if (!message) {
      clearCatalogNotice();
      return;
    }
    if (catalogNoticeTimer) clearTimeout(catalogNoticeTimer);
    catalogNoticeTimer = null;
    catalogNotice.className = `catalog-feedback catalog-feedback-${tone}`;
    catalogNotice.setAttribute("role", tone === "success" ? "status" : "alert");
    catalogNotice.setAttribute("aria-live", tone === "success" ? "polite" : "assertive");
    const icon = document.createElement("span");
    icon.className = "catalog-feedback-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = tone === "success" ? "✓" : "!";
    const body = document.createElement("div");
    body.className = "catalog-feedback-body";
    const heading = document.createElement("strong");
    heading.className = "catalog-feedback-title";
    heading.textContent = title;
    const copy = document.createElement("p");
    copy.className = "catalog-feedback-message";
    copy.textContent = message;
    body.append(heading, copy);
    if (typeof retry === "function") {
      const retryButton = document.createElement("button");
      retryButton.type = "button";
      retryButton.className = "secondary-button";
      retryButton.textContent = "Reintentar";
      retryButton.addEventListener("click", () => {
        retryButton.disabled = true;
        retry();
      });
      body.append(retryButton);
    }
    catalogNotice.replaceChildren(icon, body);
    catalogNotice.hidden = false;
    if (temporary) catalogNoticeTimer = setTimeout(clearCatalogNotice, duration);
  };
  let closeConfirmationActive = false;
  let quotationsRequest = null;
  let reportsRequest = null;
  let reportsController = null;
  let lastReportsQuery = null;
  const noticeTimers = new WeakMap();
  const setCloseConfirmation = (enabled) => {
    if (enabled === closeConfirmationActive) return;
    closeConfirmationActive = enabled;
    if (enabled) telegram?.enableClosingConfirmation?.();
    else telegram?.disableClosingConfirmation?.();
  };
  const activateView = (viewName) => {
    document.querySelectorAll(".tab").forEach((tab) => {
      const isActive = tab.dataset.view === viewName;
      tab.classList.toggle("active", isActive);
      tab.setAttribute("aria-current", isActive ? "page" : "false");
    });
    document.querySelectorAll(".view").forEach((view) => view.classList.toggle("active-view", view.id === viewName));
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    if (catalogApiUrl) {
      if (viewName === "perfil") loadProfile();
      if (viewName === "suscripcion") loadPayment();
      if (viewName === "cotizaciones") loadQuotations();
      if (viewName === "reportes") loadReports();
    }
  };
  document.querySelectorAll(".tab").forEach((tab) => tab.addEventListener("click", () => activateView(tab.dataset.view)));
  if (!catalogApiUrl) {
    setCatalogOperationalState(false);
    setCatalogNotice("La Mini App no tiene definida su API.", { title: "⚠️ Configuración incompleta" });
    return;
  }
  const formatPercent = (value) => new Intl.NumberFormat("es-PE", {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(Number(value || 0) / 100);
  const formatDate = (value) => new Intl.DateTimeFormat("es-PE", {
    dateStyle: "medium",
  }).format(new Date(value));
  const showNotice = (selector, message, { temporary = false, duration = 4000 } = {}) => {
    const notice = typeof selector === "string" ? document.querySelector(selector) : selector;
    if (!notice) return;
    const previousTimer = noticeTimers.get(notice);
    if (previousTimer) clearTimeout(previousTimer);
    noticeTimers.delete(notice);
    notice.textContent = message;
    notice.toggleAttribute("hidden", !message);
    if (temporary) {
      const timer = setTimeout(() => {
        notice.textContent = "";
        notice.toggleAttribute("hidden", true);
        noticeTimers.delete(notice);
      }, duration);
      noticeTimers.set(notice, timer);
    }
  };
  const showSkeleton = (container, count, className) => {
    if (!container) return;
    container.replaceChildren(...Array.from({ length: count }, () => {
      const item = document.createElement("div");
      item.className = `skeleton ${className}`;
      item.setAttribute("aria-hidden", "true");
      return item;
    }));
  };
  const locationsByCity = {
    Lima: ["Ancón", "Ate", "Barranco", "Breña", "Carabayllo", "Chaclacayo", "Chorrillos", "Cieneguilla", "Comas", "El Agustino", "Independencia", "Jesús María", "La Molina", "La Victoria", "Lima", "Lince", "Los Olivos", "Lurigancho-Chosica", "Lurín", "Magdalena del Mar", "Miraflores", "Pachacámac", "Pucusana", "Pueblo Libre", "Puente Piedra", "Rímac", "San Bartolo", "San Borja", "San Isidro", "San Juan de Lurigancho", "San Juan de Miraflores", "San Luis", "San Martín de Porres", "San Miguel", "Santa Anita", "Santa María del Mar", "Santa Rosa", "Santiago de Surco", "Surquillo", "Villa El Salvador", "Villa María del Triunfo"],
    Arequipa: ["Arequipa", "Cayma", "Cerro Colorado", "Jacobo Hunter", "José Luis Bustamante y Rivero", "Mariano Melgar", "Miraflores", "Paucarpata", "Sachaca", "Yanahuara"],
    Cusco: ["Cusco", "San Jerónimo", "San Sebastián", "Santiago", "Wanchaq"],
    Trujillo: ["Trujillo", "El Porvenir", "Florencia de Mora", "Huanchaco", "La Esperanza", "Víctor Larco Herrera"],
    Chiclayo: ["Chiclayo", "José Leonardo Ortiz", "La Victoria", "Pimentel"],
    Piura: ["Piura", "Castilla", "Catacaos", "Veintiséis de Octubre"],
    Ica: ["Ica", "La Tinguiña", "Parcona", "Subtanjalla"],
    Huancayo: ["Huancayo", "El Tambo", "Chilca"],
    Tacna: ["Tacna", "Alto de la Alianza", "Ciudad Nueva", "Gregorio Albarracín Lanchipa"],
    Puno: ["Puno", "Acora", "Chucuito"],
  };

  const queryParams = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const panelToken = hashParams.get("panel_token") || queryParams.get("panel_token");
  // Compatibilidad transitoria con enlaces antiguos. Las nuevas URLs usan el
  // hash; si llega un token legado por query, se elimina inmediatamente del
  // historial para que no permanezca en la URL ni pueda filtrarse por Referer.
  if (queryParams.has("panel_token") && window.history?.replaceState) {
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete("panel_token");
    window.history.replaceState({}, document.title, `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`);
  }
  const authHeaders = () => ({
    ...(telegram?.initData ? { "X-Telegram-Init-Data": telegram.initData } : {}),
    ...(panelToken ? { "X-Panel-Token": panelToken } : {}),
  });
  let paymentConfig = null;
  telegram?.ready();
  telegram?.expand();
  const user = telegram?.initDataUnsafe?.user;
  if (user) {
    const name = [user.first_name, user.last_name].filter(Boolean).join(" ");
    document.querySelector("#welcome").textContent = `Hola, ${name}. Envía los tratamientos indicados después de tu consulta y recibe tu cotización.`;
  }

  // El panel no muestra precios hasta recibir el catálogo real del tenant.
  let services = [];
  let currentCurrency = "PEN";
  let commercialAccess = null;
  const list = document.querySelector("#service-list");
  const officialServicesCount = document.querySelector("#official-services-count");
  const customServicesCount = document.querySelector("#custom-services-count");
  const canModifyCatalog = () => commercialAccess?.permitido !== false && commercialAccess?.motivo !== "error_acceso";
  const applyCommercialAccessState = () => {
    const canModify = canModifyCatalog();
    const createButton = document.querySelector("#new-catalog-service");
    if (createButton) {
      createButton.disabled = !canModify;
      createButton.title = canModify ? "Crear procedimiento personalizado" : "Activa un plan para modificar tu catálogo";
      createButton.setAttribute("aria-disabled", String(!canModify));
    }
  };
  const commercialAccessNotice = () => {
    if (!commercialAccess || commercialAccess.permitido) return null;
    if (commercialAccess.motivo === "error_acceso") {
      return { title: "⚠️ No se pudo comprobar el acceso", message: "Inténtalo nuevamente en unos segundos." };
    }
    return { title: "⚠️ Acceso comercial inactivo", message: "Puedes consultar tu catálogo e historial. Activa un plan para editar precios o procedimientos." };
  };
  const renderServices = () => {
    const query = document.querySelector("#service-search").value.trim().toLowerCase();
    const category = document.querySelector("#category-filter").value;
    const filtered = services.filter((service) =>
      (!query || `${service.name} ${service.category}`.toLowerCase().includes(query)) &&
      (category === "all" || service.category === category)
    );
    const fragment = document.createDocumentFragment();
    list.replaceChildren();
    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "table-row";
      empty.setAttribute("role", "row");
      const message = document.createElement("span");
      message.setAttribute("role", "cell");
      if (query) {
        message.textContent = "No encontramos ese tratamiento. ¿Quieres agregarlo a tu catálogo?";
      } else if (category !== "all") {
        message.textContent = "No encontramos servicios con estos filtros.";
      } else {
        message.textContent = "Aún no hay servicios en tu catálogo.";
      }
      empty.append(message, document.createElement("span"), document.createElement("span"), document.createElement("span"));
      fragment.append(empty);
      list.append(fragment);
      document.querySelector("#service-results-count")?.replaceChildren(document.createTextNode("0 servicios"));
      return;
    }
    let lastCategory = null;
    filtered.forEach((service) => {
      if (service.category !== lastCategory) {
        const categoryHeading = document.createElement("div");
        categoryHeading.className = "category-heading";
        categoryHeading.setAttribute("role", "heading");
        categoryHeading.setAttribute("aria-level", "3");
        categoryHeading.textContent = service.category;
        fragment.append(categoryHeading);
        lastCategory = service.category;
      }
      const row = document.createElement("div");
      row.className = "table-row";
      row.setAttribute("role", "row");
      row.dataset.serviceId = service.id || "";
      const name = document.createElement("span");
      name.setAttribute("role", "cell");
      name.textContent = service.name;
      if (service.description) {
        const description = document.createElement("small");
        description.className = "service-description";
        description.textContent = service.description;
        name.append(document.createElement("br"), description);
      }
      const category = document.createElement("span");
      category.className = "category";
      category.setAttribute("role", "cell");
      category.textContent = service.category;
      const price = document.createElement("span");
      price.className = "price";
      price.setAttribute("role", "cell");
      price.textContent = service.price;
      const action = document.createElement("span");
      action.className = "action-cell";
      action.setAttribute("role", "cell");
      if (service.id && (telegram?.initData || panelToken) && canModifyCatalog()) {
        const edit = document.createElement("button");
        edit.className = "edit-button";
        edit.type = "button";
        edit.textContent = "Editar precio";
        edit.setAttribute("aria-label", `Editar precio del tratamiento ${service.name}`);
        edit.title = `Editar precio del tratamiento ${service.name}`;
        action.append(edit);
      }
      row.append(name, category, price, action);
      fragment.append(row);
    });
    list.append(fragment);
    document.querySelector("#service-results-count")?.replaceChildren(document.createTextNode(`${filtered.length} servicios`));
  };
  const editPrice = (service, price, action) => {
    setCloseConfirmation(true);
    const input = document.createElement("input");
    input.className = "price-input";
    input.type = "number";
    input.min = "0.01";
    input.max = "100000";
    input.step = "0.01";
    input.value = service.priceValue ?? "";
    input.inputMode = "decimal";
    input.scrollIntoView?.({ block: "center", behavior: "auto" });
    const save = document.createElement("button");
    save.className = "save-button";
    save.type = "button";
    save.textContent = "Guardar";
    save.setAttribute("aria-label", `Guardar precio de ${service.name}`);
    const cancel = document.createElement("button");
    cancel.className = "cancel-button";
    cancel.type = "button";
    cancel.textContent = "×";
    cancel.setAttribute("aria-label", `Cancelar edición de ${service.name}`);
    cancel.title = "Cancelar edición";
    price.replaceChildren(input);
    action.replaceChildren(save, cancel);
    cancel.addEventListener("click", () => {
      setCloseConfirmation(false);
      renderServices();
    });
    save.addEventListener("click", async () => {
      const value = parsePrecioInput(input.value);
      let errorText = "";
      if (!Number.isFinite(value) || value < 0.01 || value > 100000) {
        errorText = `Ingresa un monto entre ${formatMoney(0.01, currentCurrency)} y ${formatMoney(100000, currentCurrency)}.`;
      }
      if (errorText) {
        input.classList.add("invalid");
        input.setAttribute("aria-invalid", "true");
        const errorId = `price-error-${service.id}`;
        input.setAttribute("aria-describedby", errorId);
        let error = action.querySelector(`#${errorId}`);
        if (!error) {
          error = document.createElement("small");
          error.id = errorId;
          error.className = "field-error-text";
          error.setAttribute("role", "alert");
          error.setAttribute("aria-live", "polite");
          action.append(error);
        }
        error.textContent = errorText;
        input.focus();
        return;
      }
      input.classList.remove("invalid");
      input.removeAttribute("aria-invalid");
      input.removeAttribute("aria-describedby");
      action.querySelector(".field-error-text")?.remove();
      save.disabled = true;
      try {
        const response = await fetchWithTimeout(`${catalogApiUrl}/catalogo/${service.id}/precio`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", ...authHeaders() },
          body: JSON.stringify({ price: Number(input.value) }),
        }, 10000);
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "No se pudo actualizar el precio.");
        service.priceValue = Number(payload.service.precio_venta_base);
        service.price = formatMoney(service.priceValue, currentCurrency);
        setCloseConfirmation(false);
        renderServices();
        setCatalogNotice("El precio se guardó en tu catálogo privado.", { title: "✓ Precio actualizado", tone: "success", temporary: true });
      } catch (error) {
        setCatalogNotice("No se pudo actualizar el precio. Intenta nuevamente.", { title: "⚠️ No se pudo guardar el cambio" });
        save.disabled = false;
      }
    });
  };
  const catalogForm = document.querySelector("#catalog-form");
  const catalogFormTitle = document.querySelector("#catalog-form-title");
  const catalogFormError = document.querySelector("#catalog-form-error");
  const catalogCategory = document.querySelector("#catalog-category");
  const populateCatalogCategories = (selected = "") => {
    const categories = [...new Set(services.map((service) => service.category.trim()).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, "es"));
    catalogCategory.replaceChildren(new Option("Selecciona una especialidad", ""));
    categories.forEach((category) => catalogCategory.append(new Option(category, category)));
    catalogCategory.value = categories.includes(selected) ? selected : "";
  };
  const closeCatalogForm = () => {
    catalogForm.hidden = true;
    catalogForm.reset();
    catalogFormError.textContent = "";
    setCloseConfirmation(false);
  };
  const openCatalogForm = (service = null) => {
    if (!canModifyCatalog()) {
      const notice = commercialAccessNotice();
      if (notice) setCatalogNotice(notice.message, { title: notice.title });
      return;
    }
    populateCatalogCategories(service?.category || "");
    catalogFormTitle.textContent = service ? "Editar procedimiento" : "Nuevo procedimiento";
    document.querySelector("#catalog-edit-id").value = service?.id || "";
    document.querySelector("#catalog-name").value = service?.name || "";
    document.querySelector("#catalog-price").value = service?.priceValue ?? "";
    document.querySelector("#catalog-description").value = service?.description || "";
    catalogFormError.textContent = "";
    catalogForm.hidden = false;
    setCloseConfirmation(true);
    document.querySelector("#catalog-name").focus();
  };
  document.querySelector("#catalog-form-cancel").addEventListener("click", closeCatalogForm);
  document.querySelector("#new-catalog-service").addEventListener("click", () => openCatalogForm());
  catalogForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!canModifyCatalog()) return;
    catalogFormError.textContent = "";
    const id = document.querySelector("#catalog-edit-id").value;
    const name = document.querySelector("#catalog-name").value.trim();
    const category = catalogCategory.value;
    const price = parsePrecioInput(document.querySelector("#catalog-price").value);
    const description = document.querySelector("#catalog-description").value.trim();
    if (!name || !category || !Number.isFinite(price) || price < 0.01 || price > 100000) {
      catalogFormError.textContent = "Completa nombre, especialidad y un precio entre S/ 0.01 y S/ 100,000.";
      return;
    }
    const submit = document.querySelector("#catalog-form-submit");
    submit.disabled = true;
    try {
      const response = await fetchWithTimeout(`${catalogApiUrl}${id ? `/catalogo/${id}` : "/catalogo"}`, {
        method: id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ nombre_servicio: name, categoria: category, precio: price, descripcion_comercial: description }),
      }, 10000);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "No se pudo guardar el procedimiento.");
      closeCatalogForm();
      await loadCatalog();
      setCatalogNotice(id ? "El procedimiento se actualizó en tu catálogo privado." : "El procedimiento se agregó a tu catálogo privado.", { title: id ? "✓ Procedimiento actualizado" : "✓ Procedimiento creado", tone: "success", temporary: true });
    } catch (error) {
      catalogFormError.textContent = error instanceof Error ? error.message : "No se pudo guardar el procedimiento.";
      submit.disabled = false;
    }
  });
  list.addEventListener("click", (event) => {
    const edit = event.target.closest(".edit-button");
    if (!edit || !list.contains(edit)) return;
    const row = edit.closest(".table-row");
    const service = services.find((item) => String(item.id) === row?.dataset.serviceId);
    if (!service || !row) return;
    openCatalogForm(service);
  });
  let serviceSearchTimer = null;
  document.querySelector("#service-search").addEventListener("input", () => {
    clearTimeout(serviceSearchTimer);
    serviceSearchTimer = setTimeout(renderServices, 150);
  });
  document.querySelector("#category-filter").addEventListener("change", renderServices);
  const loadCatalog = async ({ retryCount = 0 } = {}) => {
    const initData = telegram?.initData;
    if (!telegram && !panelToken) {
      setCatalogOperationalState(false);
      setCatalogNotice("Este panel debe abrirse desde el botón de Telegram.", { title: "⚠️ Abre el panel desde Telegram" });
      return;
    }
    if (!initData && !panelToken) {
      setCatalogOperationalState(false);
      setCatalogNotice("Pulsa «🔄 Reiniciar DentoBot» en Telegram y luego abre nuevamente «Abrir mi panel».", { title: "⚠️ No se encontró la sesión del panel" });
      return;
    }
    showSkeleton(list, 5, "skeleton-row");
    list.setAttribute("aria-busy", "true");
    catalogOperationalContent?.setAttribute("aria-busy", "true");
    try {
      const response = await fetchWithTimeout(catalogApiUrl, { headers: authHeaders() }, 10000);
      if (!response.ok) {
        if (response.status === 401) {
          setCatalogOperationalState(false);
          setCatalogNotice("Pulsa «🔄 Reiniciar DentoBot» en Telegram y luego abre nuevamente «Abrir mi panel».", { title: "⚠️ La sesión del panel venció" });
          return;
        }
        if (response.status === 403) {
          setCatalogOperationalState(false);
          setCatalogNotice("Pulsa «🔄 Reiniciar DentoBot» para activar una sesión nueva del panel.", { title: "⚠️ No hay una sesión activa" });
          return;
        }
        if (response.status >= 500 && retryCount === 0) {
          await loadCatalog({ retryCount: 1 });
          return;
        }
        if (response.status >= 500) {
          setCatalogOperationalState(false);
          setCatalogNotice("Revisa tu conexión e inténtalo nuevamente.", { title: "⚠️ No se pudo cargar la lista de precios", retry: () => loadCatalog() });
          return;
        }
        setCatalogOperationalState(false);
        setCatalogNotice("No se pudo validar el acceso al catálogo.", { title: "⚠️ No se pudo cargar la lista de precios" });
        return;
      }
      const payload = await response.json();
      commercialAccess = payload.access || null;
      applyCommercialAccessState();
      currentCurrency = payload.dentist.moneda || "PEN";
      services = payload.services.map((service) => ({
        id: service.id,
        name: service.nombre_servicio,
        description: service.descripcion_comercial || "",
        category: service.categoria || "General",
        priceValue: Number(service.precio_venta_base),
        price: formatMoney(service.precio_venta_base, currentCurrency),
        origin: service.origen_catalogo || "",
      }));
      const officialCount = services.filter((service) => service.origin === "oficial").length;
      const customCount = services.filter((service) => service.origin === "custom").length;
      officialServicesCount?.replaceChildren(document.createTextNode(`Servicios del catálogo: ${officialCount}`));
      customServicesCount?.replaceChildren(document.createTextNode(`Servicios personalizados: ${customCount}`));
      const categoryFilter = document.querySelector("#category-filter");
      const previousCategory = categoryFilter.value;
      const categories = [...new Set(services.map((service) => service.category.trim()).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, "es"));
      categoryFilter.replaceChildren(new Option("Todas las especialidades", "all"));
      categories.forEach((category) => categoryFilter.append(new Option(category, category)));
      categoryFilter.value = categories.includes(previousCategory) ? previousCategory : "all";
      document.querySelector("#connection-status").textContent = "Lista de precios conectada";
      setCatalogOperationalState(true);
      renderServices();
      const accessNotice = commercialAccessNotice();
      if (accessNotice) setCatalogNotice(accessNotice.message, { title: accessNotice.title });
      else clearCatalogNotice();
    } catch {
      if (retryCount === 0) {
        await loadCatalog({ retryCount: 1 });
        return;
      }
      setCatalogOperationalState(false);
      setCatalogNotice("Revisa tu conexión e inténtalo nuevamente.", { title: "⚠️ No se pudo cargar la lista de precios", retry: () => loadCatalog() });
    } finally {
      list.setAttribute("aria-busy", "false");
      catalogOperationalContent?.setAttribute("aria-busy", "false");
    }
  };
  const loadQuotations = async () => {
    if (quotationsRequest) return quotationsRequest;
    const initData = telegram?.initData;
    if (!initData && !panelToken) return;
    const quotationList = document.querySelector("#quotation-list");
    showSkeleton(quotationList, 3, "skeleton-card");
    quotationList.setAttribute("aria-busy", "true");
    quotationsRequest = (async () => {
      try {
      const response = await fetchWithTimeout(`${catalogApiUrl}/cotizaciones`, { headers: authHeaders() }, 15000);
      if (!response.ok) throw new Error("No se pudo cargar el historial.");
      const payload = await response.json();
      currentCurrency = payload.currency || currentCurrency;
      const list = quotationList;
      if (!payload.quotations?.length) {
        list.replaceChildren();
        const empty = document.createElement("div");
        empty.className = "empty-state";
        const title = document.createElement("h3");
        title.textContent = "Aún no hay cotizaciones";
        const message = document.createElement("p");
        message.textContent = "Continúa usando el bot de Telegram para generar cotizaciones por texto o nota de voz.";
        empty.append(title, message);
        list.append(empty);
        return;
      }
      list.replaceChildren();
      payload.quotations.forEach((quotation) => {
        const card = document.createElement("article");
        card.className = "quotation-card";
        const patient = document.createElement("strong");
        patient.textContent = quotation.patient;
        const date = document.createElement("span");
        date.className = "quotation-meta";
        date.textContent = formatDate(quotation.createdAt);
        const status = document.createElement("span");
        status.className = "quotation-status";
        if (quotation.status === "confirmado") status.classList.add("status-confirmado");
        if (quotation.status === "cancelado") status.classList.add("status-cancelado");
        status.textContent = ({ pendiente: "Pendiente de emisión", confirmado: "Emitida", corrigiendo: "En edición", cancelado: "Descartada" })[quotation.status] || quotation.status;
        const total = document.createElement("span");
        total.className = "quotation-total";
        total.textContent = formatMoney(quotation.total, quotation.currency || currentCurrency);
        const details = document.createElement("details");
        details.className = "quotation-details";
        const summary = document.createElement("summary");
        summary.textContent = "Ver cotización";
        const detailBody = document.createElement("div");
        detailBody.className = "quotation-detail-body";
        const detailTitle = document.createElement("strong");
        detailTitle.textContent = `Detalle para ${quotation.patient}`;
        detailBody.append(detailTitle);
        const items = document.createElement("ul");
        items.className = "quotation-items";
        (quotation.items || []).forEach((item) => {
          const line = document.createElement("li");
          const tooth = item.tooth ? ` · Pieza ${item.tooth}` : "";
          line.textContent = `${item.name}${tooth} · ${item.quantity} × ${formatMoney(item.unitPrice, quotation.currency || currentCurrency)} = ${formatMoney(item.subtotal, quotation.currency || currentCurrency)}`;
          if (item.observation) {
            const note = document.createElement("small");
            note.textContent = `Observación: ${item.observation}`;
            line.append(note);
          }
          items.append(line);
        });
        detailBody.append(items);
        if (quotation.discountPercentage > 0) {
          const discount = document.createElement("p");
          discount.className = "quotation-detail-note";
          discount.textContent = `Descuento aplicado: ${quotation.discountPercentage}% (${formatMoney(quotation.discount, quotation.currency || currentCurrency)})`;
          detailBody.append(discount);
        }
        const finalTotal = document.createElement("p");
        finalTotal.className = "quotation-detail-total";
        finalTotal.textContent = `Total cotizado: ${formatMoney(quotation.total, quotation.currency || currentCurrency)}`;
        detailBody.append(finalTotal);
        const pdfButton = document.createElement("button");
        pdfButton.type = "button";
        pdfButton.className = "quotation-pdf-button";
        pdfButton.textContent = "Generar PDF y enviarlo al chat";
        pdfButton.addEventListener("click", async () => {
          pdfButton.disabled = true;
          pdfButton.textContent = "Generando PDF…";
          try {
      const pdfResponse = await fetchWithTimeout(`${catalogApiUrl}/cotizaciones/${quotation.id}/pdf`, {
              method: "POST",
              headers: authHeaders(),
            });
            const result = await pdfResponse.json();
            if (!pdfResponse.ok) throw new Error(result.error || "No se pudo enviar el PDF.");
            pdfButton.textContent = "PDF enviado al chat";
            status.textContent = "Emitida";
            // Dejamos una confirmación breve y volvemos al chat para que el
            // dentista vea inmediatamente el documento recibido.
            setTimeout(() => telegram?.close(), 700);
          } catch (error) {
            pdfButton.disabled = false;
            pdfButton.textContent = "Reintentar envío del PDF";
            const errorNote = document.createElement("small");
            errorNote.className = "quotation-detail-note";
            errorNote.textContent = error instanceof Error ? error.message : "No se pudo enviar el PDF.";
            detailBody.append(errorNote);
          }
        });
        detailBody.append(pdfButton);
        if (quotation.notes) {
          const notes = document.createElement("p");
          notes.className = "quotation-detail-note";
          notes.textContent = `Notas: ${quotation.notes}`;
          detailBody.append(notes);
        }
        details.append(summary, detailBody);
        card.append(patient, date, status, total, details);
        list.append(card);
      });
      } catch {
      const quotationList = document.querySelector("#quotation-list");
      quotationList.replaceChildren();
      const empty = document.createElement("div");
      empty.className = "empty-state";
      const title = document.createElement("h3");
      title.textContent = "No se pudo cargar el historial";
      const message = document.createElement("p");
      message.textContent = "Revisa tu conexión y vuelve a intentarlo desde esta pestaña.";
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "secondary-button";
      retry.textContent = "Reintentar";
      retry.addEventListener("click", loadQuotations);
      empty.append(title, message, retry);
      quotationList.append(empty);
      }
      finally {
        quotationList.setAttribute("aria-busy", "false");
      }
    })();
    try {
      return await quotationsRequest;
    } finally {
      quotationsRequest = null;
    }
  };
  const loadReports = async (force = false) => {
    if (!telegram?.initData && !panelToken) return;
    const notice = document.querySelector("#report-notice p");
    const fromInput = document.querySelector("#report-from");
    const toInput = document.querySelector("#report-to");
    const now = new Date();
    if (!fromInput.value) fromInput.value = formatLimaMonthStart(now);
    if (!toInput.value) toInput.value = formatLimaDate(now);
    const queryKey = `${fromInput.value}|${toInput.value}`;
    if (reportsRequest && reportsRequest.queryKey !== queryKey) {
      reportsController?.abort();
      reportsRequest = null;
      reportsController = null;
    }
    if (reportsRequest) return reportsRequest.promise;
    if (!force && queryKey === lastReportsQuery) return;
    lastReportsQuery = queryKey;
    showSkeleton(document.querySelector("#report-summary"), 4, "skeleton-metric");
    showSkeleton(document.querySelector("#report-comparison"), 3, "skeleton-line");
    showSkeleton(document.querySelector("#top-services"), 4, "skeleton-line");
    document.querySelector("#report-summary")?.setAttribute("aria-busy", "true");
    reportsController = new AbortController();
    const requestController = reportsController;
    const requestPromise = (async () => {
      try {
      const query = new URLSearchParams({ from: fromInput.value, to: toInput.value });
      const response = await fetchWithTimeout(`${catalogApiUrl}/reportes?${query}`, { headers: { ...authHeaders() }, signal: requestController.signal }, 15000);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "No se pudo cargar el reporte.");
      if (queryKey !== `${fromInput.value}|${toInput.value}`) return;
      const summary = payload.summary;
      const emittedRate = summary.total ? (summary.emitted / summary.total) * 100 : 0;
      const periodLabel = (period) => {
        const from = formatDate(`${period.from}T00:00:00Z`);
        const to = formatDate(new Date(new Date(`${period.to}T00:00:00Z`).getTime() - 86400000));
        return `${from} – ${to}`;
      };
      notice.textContent = `Resumen del ${periodLabel(payload.period)}. Comparado con ${periodLabel(payload.previousPeriod)}.${payload.has_more ? " Se muestran las primeras 500 solicitudes; reduce el período para consultar un rango más pequeño." : ""}`;
      const cards = [
        { label: "El bot recibió", value: String(summary.total), detail: `solicitudes de cotización · Valor total: ${formatMoney(summary.quotedTotal, payload.currency)}` },
        { label: "Se generaron", value: String(summary.emitted), detail: `cotizaciones en PDF · Valor total: ${formatMoney(summary.emittedTotal, payload.currency)}` },
        { label: "Tasa de emisión", value: formatPercent(emittedRate), detail: "de las solicitudes recibidas" },
        { label: "Valor promedio", value: formatMoney(summary.emittedAverage, payload.currency), detail: "por cotización en PDF" },
      ];
      const reportSummary = document.querySelector("#report-summary");
      reportSummary.replaceChildren();
      cards.forEach(({ label, value, detail }) => {
        const card = document.createElement("article");
        card.className = "metric-card";
        const title = document.createElement("span");
        title.textContent = label;
        const amount = document.createElement("strong");
        amount.textContent = String(value);
        const supporting = document.createElement("small");
        supporting.className = "metric-detail";
        supporting.textContent = detail;
        card.append(title, amount, supporting);
        reportSummary.append(card);
      });
      const comparison = document.querySelector("#report-comparison");
      comparison.replaceChildren();
      const heading = document.createElement("div");
      heading.className = "section-heading";
      const headingContent = document.createElement("div");
      const headingEyebrow = document.createElement("p");
      headingEyebrow.className = "eyebrow";
      headingEyebrow.textContent = "Comparación";
      const headingTitle = document.createElement("h3");
      headingTitle.textContent = "Periodo anterior";
      headingContent.append(headingEyebrow, headingTitle);
      heading.append(headingContent);
      comparison.append(heading);
      const comparisonRows = [
        ["Cotizaciones registradas", summary.total, payload.previousSummary.total],
        ["Cotizaciones emitidas", summary.emitted, payload.previousSummary.emitted],
        ["Monto total emitido", formatMoney(summary.emittedTotal, payload.currency), formatMoney(payload.previousSummary.emittedTotal, payload.currency)],
      ];
      comparisonRows.forEach(([label, current, previous]) => {
        const row = document.createElement("div");
        row.className = "comparison-row";
        const name = document.createElement("span");
        name.textContent = label;
        const values = document.createElement("div");
        values.className = "comparison-values";
        const currentValue = document.createElement("strong");
        currentValue.textContent = `Actual: ${current}`;
        const previousValue = document.createElement("small");
        previousValue.className = "comparison-delta";
        previousValue.textContent = `Anterior: ${previous}`;
        values.append(currentValue, previousValue);
        row.append(name, values);
        comparison.append(row);
      });
      const topServices = document.querySelector("#top-services");
      topServices.replaceChildren();
      if (!payload.topServices?.length) {
        const empty = document.createElement("p");
        empty.className = "muted";
        empty.textContent = "Aún no hay tratamientos registrados este mes.";
        topServices.append(empty);
        return;
      }
      payload.topServices.forEach((service) => {
        const row = document.createElement("div");
        row.className = "top-service";
        const name = document.createElement("span");
        name.textContent = service.name;
        const count = document.createElement("strong");
        count.textContent = `${service.count} ${service.count === 1 ? "solicitud" : "solicitudes"}`;
        row.append(name, count);
        topServices.append(row);
      });
      } catch (error) {
      if (error?.name === "AbortError") return;
      lastReportsQuery = null;
      document.querySelector("#report-summary")?.replaceChildren();
      document.querySelector("#report-comparison")?.replaceChildren();
      document.querySelector("#top-services")?.replaceChildren();
      notice.textContent = error?.name === "TimeoutError"
        ? "El reporte tardó demasiado. Revisa tu conexión y vuelve a intentarlo."
        : "No se pudo cargar el reporte. Revisa tu conexión y pulsa “Aplicar filtros” para reintentar.";
      }
      finally {
        if (reportsRequest?.queryKey === queryKey) document.querySelector("#report-summary")?.setAttribute("aria-busy", "false");
      }
    })();
    reportsRequest = { queryKey, promise: requestPromise };
    try {
      return await requestPromise;
    } finally {
      if (reportsRequest?.promise === requestPromise) {
        reportsRequest = null;
        reportsController = null;
      }
    }
  };
  document.querySelector("#report-apply")?.addEventListener("click", () => loadReports(true));
  const loadProfile = async () => {
    if (!telegram?.initData && !panelToken) return;
    try {
      const response = await fetchWithTimeout(`${catalogApiUrl}/perfil`, { headers: authHeaders() }, 10000);
      if (!response.ok) throw new Error("No se pudo cargar el perfil.");
      const profile = (await response.json()).profile || {};
      const form = document.querySelector("#profile-form");
      Object.entries(profile).forEach(([key, value]) => { if (form.elements[key]) form.elements[key].value = value || ""; });
      syncPaletteOptions();
      if (profile.logo_url) {
        setLogoPreview(profile.logo_url);
        logoNotice.textContent = "Logo guardado.";
      } else {
        setLogoPreview("", true);
        logoPreview.hidden = true;
        logoNotice.textContent = "Aún no hay un logo guardado.";
      }
      populateCities(profile.ciudad);
      populateDistricts(profile.ciudad, profile.distrito);
    } catch (error) { document.querySelector("#profile-notice").textContent = error.message; }
  };
  const paymentNotice = document.querySelector("#payment-notice p");
  const paymentNoticeBox = document.querySelector("#payment-notice");
  const paymentPlans = document.querySelector("#payment-plans");
  const checkoutButton = document.querySelector("#checkout-pro-button");
  let selectedPlanId = "pass_1m";
  let activeCheckoutIdempotencyKey = null;
  const createCheckoutIdempotencyKey = () => {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    return `checkout-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  };
  const showPaymentPlans = () => {
    const plans = paymentConfig?.plans || {};
    paymentPlans.replaceChildren();
    const planIds = Object.keys(plans);
    if (planIds.length && !Object.hasOwn(plans, selectedPlanId)) selectedPlanId = planIds[0];
    const activePlanId = selectedPlanId;
    const basePlan = Object.values(plans).find((plan) => Number(plan.days) === 30);
    const baseMonthly = basePlan ? Number(basePlan.amountPen) : null;
    Object.entries(plans).forEach(([id, plan], index) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "payment-plan";
      card.dataset.planId = id;
      card.tabIndex = id === activePlanId ? 0 : -1;
      card.setAttribute("role", "radio");
      card.setAttribute("aria-checked", String(id === activePlanId));
      card.setAttribute("aria-setsize", String(planIds.length));
      card.setAttribute("aria-posinset", String(index + 1));
      // Present the configured access period in whole commercial months so the
      // annual pass (365 days) is compared against 12 monthly passes rather
      // than against 12.166 technical 30-day periods.
      const months = Math.max(1, Math.round(Number(plan.days) / 30));
      const monthly = months > 1 ? `Equivale a ${formatMoney(Number(plan.amountPen) / months, "PEN")} al mes` : "Acceso por 30 días";
      const savings = baseMonthly && months > 1 ? Math.max(0, baseMonthly * months - Number(plan.amountPen)) : 0;
      const title = document.createElement("strong");
      title.textContent = plan.label || `Plan por ${plan.days} días`;
      const details = document.createElement("span");
      details.textContent = `${formatMoney(plan.amountPen, "PEN")} · ${monthly}`;
      card.append(title, details);
      if (savings > 0) {
        const savingsLabel = document.createElement("em");
        savingsLabel.textContent = `Ahorro: ${formatMoney(savings, "PEN")}`;
        card.append(savingsLabel);
      }
      if (id === "pass_6m") {
        card.classList.add("payment-plan-recommended");
        const recommended = document.createElement("small");
        recommended.className = "payment-recommended";
        recommended.textContent = "Más elegido";
        card.append(recommended);
      }
      card.setAttribute("aria-label", `${title.textContent}: ${details.textContent}${savings > 0 ? `, ahorro ${formatMoney(savings, "PEN")}` : ""}`);
      card.addEventListener("click", () => {
        if (id !== selectedPlanId) activeCheckoutIdempotencyKey = null;
        selectedPlanId = id;
        showPaymentPlans();
      });
      card.addEventListener("keydown", (event) => {
        const currentIndex = planIds.indexOf(id);
        let nextIndex = currentIndex;
        if (event.key === "ArrowDown" || event.key === "ArrowRight") nextIndex = (currentIndex + 1) % planIds.length;
        if (event.key === "ArrowUp" || event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + planIds.length) % planIds.length;
        if (event.key === "Home") nextIndex = 0;
        if (event.key === "End") nextIndex = planIds.length - 1;
        if (nextIndex === currentIndex) return;
        event.preventDefault();
        if (planIds[nextIndex] !== selectedPlanId) activeCheckoutIdempotencyKey = null;
        selectedPlanId = planIds[nextIndex];
        showPaymentPlans();
        paymentPlans.querySelector(`[data-plan-id="${selectedPlanId}"]`)?.focus();
      });
      paymentPlans.append(card);
    });
    checkoutButton.disabled = !Object.hasOwn(plans, selectedPlanId);
  };
  const openMercadoPagoCheckout = (url) => {
    if (!url) throw new Error("Mercado Pago no devolvió un enlace de pago.");
    if (telegram?.openLink) telegram.openLink(url);
    else window.location.assign(url);
  };
  const startExternalPayment = async () => {
    checkoutButton.disabled = true;
    activeCheckoutIdempotencyKey ||= createCheckoutIdempotencyKey();
    paymentNotice.textContent = "Preparando el pago seguro de Mercado Pago…";
    try {
      const response = await fetchWithTimeout(`${catalogApiUrl}/checkout/create-preference`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-idempotency-key": activeCheckoutIdempotencyKey,
          ...authHeaders(),
        },
        body: JSON.stringify({ plan_id: selectedPlanId }),
      }, 20000);
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) activeCheckoutIdempotencyKey = null;
        const technicalCode = result.technicalCode ? ` Código: ${result.technicalCode}.` : "";
        throw new Error(`${result.error || "No se pudo preparar el pago."}${technicalCode}`);
      }
      paymentNotice.textContent = "Redirigiendo al pago seguro de Mercado Pago…";
      activeCheckoutIdempotencyKey = null;
      openMercadoPagoCheckout(result.init_point);
    } catch (error) {
      paymentNotice.textContent = error instanceof Error ? error.message : "No se pudo preparar el pago.";
    } finally {
      checkoutButton.disabled = false;
    }
  };
  const loadPayment = async () => {
    if (!telegram?.initData && !panelToken) return;
    try {
      paymentNoticeBox?.classList.remove("notice-error");
      const response = await fetchWithTimeout(`${catalogApiUrl}/pagos/configuracion`, { headers: authHeaders() }, 10000);
      const payload = await response.json();
      if (response.status === 401) {
        const sessionMessage = "Pulsa «🔄 Reiniciar DentoBot» en Telegram y luego abre nuevamente «Abrir mi panel».";
        setCatalogOperationalState(false);
        setCatalogNotice(sessionMessage, { title: "⚠️ La sesión del panel venció" });
        paymentConfig = null;
        paymentPlans.replaceChildren();
        checkoutButton.disabled = true;
        paymentNoticeBox?.classList.add("notice-error");
        paymentNotice.textContent = `La sesión del panel venció. ${sessionMessage}`;
        return;
      }
      if (!response.ok || !payload.plans || Object.keys(payload.plans).length === 0) {
        throw new Error("Mercado Pago no está configurado.");
      }
      paymentConfig = payload;
      showPaymentPlans();
      paymentNotice.textContent = "Elige un plan para activar tu acceso en Mercado Pago.";
    } catch (error) {
      paymentNoticeBox?.classList.add("notice-error");
      paymentNotice.textContent = error instanceof Error ? error.message : "No se pudo cargar el pago.";
      paymentPlans.replaceChildren();
    }
  };
  checkoutButton.addEventListener("click", startExternalPayment);
  const citySelect = document.querySelector("#profile-city");
  const districtSelect = document.querySelector("#profile-district");
  const paletteSelect = document.querySelector("#palette-select");
  const paletteOptions = document.querySelectorAll("[data-palette]");
  const syncPaletteOptions = () => {
    paletteOptions.forEach((option, index) => {
      const selected = option.dataset.palette === paletteSelect.value;
      option.setAttribute("role", "radio");
      option.setAttribute("aria-checked", String(selected));
      option.setAttribute("aria-pressed", String(selected));
      option.setAttribute("aria-setsize", String(paletteOptions.length));
      option.setAttribute("aria-posinset", String(index + 1));
      option.tabIndex = selected ? 0 : -1;
    });
  };
  paletteOptions.forEach((option, index) => {
    option.addEventListener("click", () => {
      paletteSelect.value = option.dataset.palette;
      syncPaletteOptions();
    });
    option.addEventListener("keydown", (event) => {
      let nextIndex = index;
      if (event.key === "ArrowDown" || event.key === "ArrowRight") nextIndex = (index + 1) % paletteOptions.length;
      if (event.key === "ArrowUp" || event.key === "ArrowLeft") nextIndex = (index - 1 + paletteOptions.length) % paletteOptions.length;
      if (event.key === "Home") nextIndex = 0;
      if (event.key === "End") nextIndex = paletteOptions.length - 1;
      if (nextIndex === index) return;
      event.preventDefault();
      paletteSelect.value = paletteOptions[nextIndex].dataset.palette;
      syncPaletteOptions();
      paletteOptions[nextIndex].focus();
    });
  });
  paletteSelect.addEventListener("change", syncPaletteOptions);
  syncPaletteOptions();
  const populateCities = (selectedCity = "") => {
    citySelect.replaceChildren(new Option("Selecciona una ciudad", ""));
    Object.keys(locationsByCity).forEach((city) => citySelect.append(new Option(city, city)));
    if (selectedCity && !locationsByCity[selectedCity]) citySelect.append(new Option(selectedCity, selectedCity));
    citySelect.value = selectedCity || "";
  };
  const populateDistricts = (city, selectedDistrict = "") => {
    const districts = locationsByCity[city] || [];
    districtSelect.replaceChildren(new Option(city ? "Selecciona un distrito" : "Selecciona una ciudad", ""));
    districts.forEach((district) => districtSelect.append(new Option(district, district)));
    if (selectedDistrict && !districts.includes(selectedDistrict)) districtSelect.append(new Option(selectedDistrict, selectedDistrict));
    districtSelect.value = selectedDistrict || "";
    districtSelect.disabled = !city;
  };
  citySelect.addEventListener("change", () => populateDistricts(citySelect.value));
  populateCities();
  populateDistricts("");
  const profileForm = document.querySelector("#profile-form");
  profileForm.addEventListener("input", () => setCloseConfirmation(true));
  profileForm.addEventListener("change", () => setCloseConfirmation(true));
  profileForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!telegram?.initData && !panelToken) return;
    const form = event.currentTarget;
    const button = form.querySelector("button[type=submit]");
    const payload = Object.fromEntries(new FormData(form).entries());
    button.disabled = true;
    try {
      const response = await fetchWithTimeout(`${catalogApiUrl}/perfil`, { method: "PATCH", headers: { "Content-Type": "application/json", ...authHeaders() }, body: JSON.stringify(payload) }, 10000);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "No se pudo guardar el perfil.");
      showNotice("#profile-notice", "Perfil actualizado correctamente.", { temporary: true });
      setCloseConfirmation(false);
    } catch (error) { document.querySelector("#profile-notice").textContent = error.message; }
    button.disabled = false;
  });
  const logoInput = document.querySelector("#profile-logo");
  const logoName = document.querySelector("#profile-logo-name");
  const logoPreview = document.querySelector("#logo-preview");
  const logoNotice = document.querySelector("#logo-notice");
  let compressedLogo = null;
  let logoPreviewUrl = null;
  let previousLogoPreview = { src: "", hidden: true };
  const setLogoPreview = (src, hidden = false) => {
    if (logoPreviewUrl && logoPreviewUrl !== src) URL.revokeObjectURL(logoPreviewUrl);
    logoPreviewUrl = src?.startsWith("blob:") ? src : null;
    logoPreview.src = src || "";
    logoPreview.hidden = hidden || !src;
  };
  const refreshProfileLogo = async () => {
    const response = await fetchWithTimeout(`${catalogApiUrl}/perfil`, { headers: authHeaders() }, 10000);
    if (!response.ok) throw new Error("No se pudo confirmar el logo guardado.");
    const profile = (await response.json()).profile || {};
    if (!profile.logo_url) throw new Error("No se pudo confirmar el logo guardado.");
    setLogoPreview(profile.logo_url);
  };
  const uploadLogo = async () => {
    if (!compressedLogo) return;
    const formData = new FormData();
    const filename = compressedLogo.type === "image/jpeg" ? "logo.jpg" : "logo.png";
    formData.append("logo", compressedLogo, filename);
    const response = await fetchWithTimeout(`${catalogApiUrl}/logo`, { method: "POST", headers: authHeaders(), body: formData }, 20000);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "No se pudo guardar el logo.");
  };
  const compressLogo = (file) => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      // El logo se muestra en un área pequeña del PDF; 320 px conserva
      // nitidez suficiente y reduce drásticamente el peso del PNG.
      const maxSize = 320;
      const scale = Math.min(1, maxSize / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext("2d");
      if (!context) { URL.revokeObjectURL(image.src); return reject(new Error("No se pudo preparar la imagen.")); }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      // Conserva JPG como JPG; solo mantiene PNG cuando el original es PNG.
      // Esto evita convertir un archivo ya comprimido a PNG sin beneficio real.
      const outputType = file.type === "image/png" ? "image/png" : "image/jpeg";
      const quality = outputType === "image/jpeg" ? 0.82 : undefined;
      canvas.toBlob(
        (blob) => blob ? resolve(blob) : reject(new Error("No se pudo preparar el logo.")),
        outputType,
        quality,
      );
      URL.revokeObjectURL(image.src);
    };
    image.onerror = () => { URL.revokeObjectURL(image.src); reject(new Error("El archivo no es una imagen válida.")); };
    image.src = URL.createObjectURL(file);
  });
  logoInput.addEventListener("change", async () => {
    const file = logoInput.files?.[0];
    if (!file) return;
    logoName.textContent = file.name;
    logoNotice.textContent = "Comprimiendo logo…";
    try {
      previousLogoPreview = { src: logoPreview.src, hidden: logoPreview.hidden };
      compressedLogo = await compressLogo(file);
      setLogoPreview(URL.createObjectURL(compressedLogo));
      logoNotice.textContent = `Subiendo logo (${Math.round(compressedLogo.size / 1024)} KB)…`;
      await uploadLogo();
      await refreshProfileLogo();
      compressedLogo = null;
      showNotice(logoNotice, "Logo guardado correctamente.", { temporary: true });
    } catch (error) {
      compressedLogo = null;
      setLogoPreview(previousLogoPreview.src, previousLogoPreview.hidden);
      logoNotice.textContent = error instanceof Error ? error.message : "No se pudo preparar el logo.";
    }
  });
  renderServices();
  loadCatalog();

  activateView(document.querySelector(".tab.active")?.dataset.view || "catalogo");
})();
