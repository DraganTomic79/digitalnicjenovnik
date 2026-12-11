/* ===== INDEX SCRIPT ===== */
/* Uvoz Firebase konfiguracije i potrebnih funkcija za rad s bazom podataka */
import { db } from './firebase-config-kafic4.js';
import { collection, getDocs, onSnapshot, query, orderBy } from "https://www.gstatic.com/firebasejs/10.12.1/firebase-firestore.js";

class MenuApp {
  constructor() {
    /* Glavno stanje aplikacije - sadrži sve podatke i zastavice za praćenje učitavanja */
    this.state = { allMainCategories: [], allCategories: [], allSubcategories: [], allItems: [], isUpdating: false, updateTimeout: null, loadedStates: { glavneKategorije: false, kategorije: false, podkategorije: false, artikli: false } };
    this.currencyCode = '';
    /* Dohvaćanje svih potrebnih DOM elemenata jednim pozivom */
    this.elements = ['categoryTabs', 'tabContent', 'logoContainer', 'siteLogo', 'heroTitle', 'heroSubtitle', 'siteFooter', 'footerText', 'instagramLink', 'facebookLink', 'youtubeLink', 'twitterLink', 'tiktokLink', 'scrollToTop', 'searchBox', 'searchInput', 'searchClear', 'searchResults'].reduce((elements, id) => { elements[id] = document.getElementById(id); return elements; }, {});
    this.translationManager = null;
    this.initializeApp();
  }

  /* Čeka da translation manager bude dostupan prije nastavka inicijalizacije */
  waitForTranslationManager() {
    return new Promise((resolve) => {
      if (window.indexTranslationManager) {
        this.translationManager = window.indexTranslationManager;
        resolve();
      } else {
        const checkInterval = setInterval(() => {
          if (window.indexTranslationManager) {
            this.translationManager = window.indexTranslationManager;
            clearInterval(checkInterval);
            resolve();
          }
        }, 50);
      }
    });
  }

  /* Pokretanje aplikacije - učitava podatke, postavlja listenere i inicira UI */
  async initializeApp() {
    console.log('Starting MenuApp...');
    await this.waitForTranslationManager();
    try { 
      await Promise.all([this.loadInitialData(), this.loadWebSettings()]); 
      this.setupRealTimeUpdates(); 
      this.initUIFeatures(); 
    } catch (error) { 
      console.error('Application initialization error:', error); 
      this.showError(); 
    }
  }

  /* Osvježava UI kada se promijene prijevodi */
  refreshWithTranslations() {
    console.log('Refreshing UI with new translations...');
    this.updateSearchTexts();
    this.createMainTabs();
  }

  /* Učitava početne podatke iz svih kolekcija */
  async loadInitialData() {
    try {
      console.log('Loading initial data...');
      /* Paralelno učitavanje svih kolekcija za bolju performansu */
      const [glavneKatSnapshot, katSnapshot, podkatSnapshot, meniSnapshot] = await Promise.all([
        this.loadCollection('glavne-kategorije'), 
        this.loadCollection('kategorije'), 
        this.loadCollection('podkategorije'), 
        this.loadCollection('meni')
      ]);
      this.resetState(); 
      this.processSnapshots(glavneKatSnapshot, katSnapshot, podkatSnapshot, meniSnapshot); 
      this.sortDataArrays();
      console.log(`Loaded: ${this.state.allMainCategories.length} main, ${this.state.allCategories.length} categories, ${this.state.allSubcategories.length} subcategories, ${this.state.allItems.length} items`);
      this.createMainTabs();
    } catch (error) { 
      console.error('Data loading error:', error); 
      this.showError(); 
    }
  }

  /* Učitava jednu kolekciju sa fallback opcijama */
  async loadCollection(collectionName) {
    try { 
      return await getDocs(query(collection(db, collectionName), orderBy("sortOrder", "asc"))); 
    } catch (error) { 
      try { 
        return await getDocs(collection(db, collectionName)); 
      } catch (fallbackError) { 
        return { forEach: () => {} }; 
      } 
    }
  }

  /* Resetuje stanje aplikacije prije učitavanja novih podataka */
  resetState() { 
    this.state.allMainCategories = []; 
    this.state.allCategories = []; 
    this.state.allSubcategories = []; 
    this.state.allItems = []; 
  }

  /* Obrađuje podatke iz svih kolekcija */
  processSnapshots(glavneKatSnapshot, katSnapshot, podkatSnapshot, meniSnapshot) {
    this.processSnapshot(glavneKatSnapshot, this.state.allMainCategories);
    katSnapshot.forEach(doc => { 
      const data = doc.data(); 
      this.state.allCategories.push({ 
        id: doc.id, 
        ...data, 
        sortOrder: data.sortOrder || 999, 
        glavnaKategorijaId: data.glavnaKategorijaId || null 
      }); 
    });
    podkatSnapshot.forEach(doc => { 
      const data = doc.data(); 
      this.state.allSubcategories.push({ 
        id: doc.id, 
        ...data, 
        sortOrder: data.sortOrder || 999, 
        kategorijaId: data.kategorijaId || null 
      }); 
    });
    this.processSnapshot(meniSnapshot, this.state.allItems);
  }

  /* Obrađuje pojedinačni Firestore snapshot i dodaje podatke u ciljni niz */
  processSnapshot(snapshot, targetArray) { 
    if (snapshot && snapshot.forEach) 
      snapshot.forEach(doc => targetArray.push({ 
        id: doc.id, 
        ...doc.data(), 
        sortOrder: doc.data().sortOrder || 999 
      })); 
  }

  /* Sortira nizove podataka po redoslijedu */
  sortDataArrays() { 
    const sortByOrder = (a, b) => (a.sortOrder || 999) - (b.sortOrder || 999); 
    this.state.allMainCategories.sort(sortByOrder); 
    this.state.allCategories.sort(sortByOrder); 
    this.state.allSubcategories.sort(sortByOrder); 
  }

  /* Kreira glavni prikaz tabova na stranici */
  createMainTabs() {
    if (this.state.isUpdating) return;
    this.state.isUpdating = true; 
    this.clearContainers();
    this.state.sidebarTree = this.buildSidebarTree();
    this.renderSidebar();
    this.state.isUpdating = false;
    /* Ako je pretraga aktivna (npr. stigla izmjena iz baze), osvježi i rezultate */
    if (this.searchActive) this.runSearch();
  }

  /* ══════ SIDEBAR — gradi stablo kategorija (isti fallback poredak kao stari tab sistem) ══════ */
  buildSidebarTree() {
    let tree;
    if (this.state.allMainCategories.length > 0) {
      tree = this.state.allMainCategories.map(glavna => {
        const kategorije = this.getSubcategoriesForMain(glavna.id);
        if (kategorije.length === 0) return null;
        return {
          id: glavna.id, naziv: glavna.naziv, ikona: glavna.ikona, isTop: true,
          children: kategorije.map(kat => {
            const podkategorije = this.getSubcategoriesForCategory(kat.id);
            const katPromo = this.isPromotion(kat);
            const katAlcoholic = this.isAlcoholicCategory(kat);
            return {
              id: kat.id, naziv: kat.naziv, ikona: kat.ikonaKategorije || kat.ikona,
              alcoholic: katAlcoholic, promo: katPromo,
              children: podkategorije.map(pod => {
                const pAlc = this.isAlcoholicSubcategory(pod);
                const pPromo = this.isPromotion(pod);
                return {
                  id: pod.id, naziv: pod.naziv, ikona: pod.ikonaKategorije || pod.ikona,
                  alcoholic: pAlc, promo: pPromo,
                  alcKey: pAlc ? 'k' + kat.id : null, promoKey: pPromo ? 'k' + kat.id : null,
                  leaf: true, itemsOf: pod.naziv, parentNaziv: kat.naziv
                };
              })
            };
          })
        };
      }).filter(Boolean);
    } else {
      const podkategorijeSSadrzajem = this.state.allSubcategories.filter(p => this.getItemsForSubcategory(p.naziv).length > 0);
      if (podkategorijeSSadrzajem.length > 0) {
        tree = podkategorijeSSadrzajem.map(pod => {
          const roditelj = this.state.allCategories.find(k => k.id === pod.kategorijaId || k.naziv === pod.kategorija);
          const pAlc = this.isAlcoholicSubcategory(pod);
          const pPromo = this.isPromotion(pod);
          return {
            id: pod.id, naziv: pod.naziv, ikona: pod.ikonaKategorije || pod.ikona,
            alcoholic: pAlc, promo: pPromo,
            alcKey: pAlc ? (roditelj ? 'k' + roditelj.id : 'p' + pod.id) : null,
            promoKey: pPromo ? (roditelj ? 'k' + roditelj.id : 'p' + pod.id) : null,
            leaf: true, itemsOf: pod.naziv, parentNaziv: roditelj ? roditelj.naziv : null
          };
        });
      } else {
        const kategorijeSSadrzajem = this.state.allCategories.filter(k => this.getItemsForSubcategory(k.naziv).length > 0);
        tree = kategorijeSSadrzajem.map(kat => ({
          id: kat.id, naziv: kat.naziv, ikona: kat.ikonaKategorije || kat.ikona,
          alcoholic: this.isAlcoholicCategory(kat), promo: this.isPromotion(kat), leaf: true, itemsOf: kat.naziv
        }));
      }
    }
    tree.forEach(n => this.computeNodeCount(n));
    return tree;
  }

  /* Računa broj artikala po čvoru (list = direktan broj, grupa = zbir djece); rekurzivno */
  computeNodeCount(node) {
    if (node.leaf) {
      node.count = this.getItemsForSubcategory(node.itemsOf).length;
      return node.count;
    }
    node.count = (node.children || []).reduce((sum, c) => sum + this.computeNodeCount(c), 0);
    return node.count;
  }

  /* Crta cijeli sidebar iz stabla; podrazumijevano prikazuje SVE artikle (bez skrolanja/otvaranja grupa) */
  renderSidebar() {
    const sidebarEl = this.elements.categoryTabs;
    if (!sidebarEl) return;
    if (!this.state.sidebarTree || this.state.sidebarTree.length === 0) {
      this.showEmptyState();
      return;
    }
    const allLabel = this.translationManager ? this.translationManager.t('allItems', 'Svi artikli') : 'Svi artikli';
    const allBtn = `<button class="side-item leaf all-items active" data-node-id="__ALL__" onclick="window.menuApp.selectAllItems(this)">
      <span class="side-left"><i class="fas fa-border-all"></i><span class="side-label">${this.sanitizeHtml(allLabel)}</span></span>
    </button>`;
    sidebarEl.innerHTML = allBtn + this.state.sidebarTree.map(n => this.renderSidebarNode(n)).join('');
    this.renderAllItemsGrid(); // podrazumijevani prikaz — bez skrolanja, ostaje na vrhu ispod hedera
  }

  /* Rekurzivno drta jedan čvor (grupu ili list) sidebar stabla */
  renderSidebarNode(node) {
    const ikonaVal = node.ikona;
    const icon = ikonaVal && ikonaVal.startsWith('http')
      ? `<img src="${ikonaVal}" class="side-icon" alt="">`
      : `<i class="fas ${(ikonaVal && ikonaVal.startsWith('fa-')) ? ikonaVal : (node.isTop ? 'fa-layer-group' : (node.leaf ? 'fa-tag' : 'fa-folder'))}"></i>`;
    const name = this.translationManager ? this.translationManager.translateCategory(node.naziv) : node.naziv;
    const countBadge = `<span class="item-count">${node.count || 0}</span>`;

    if (node.leaf) {
      const age = node.alcoholic ? '<span class="age-restrictor">18+</span>' : '';
      return `<button class="side-item leaf" data-node-id="${node.id}" onclick="window.menuApp.selectSidebarLeaf('${node.id}', this)">
        <span class="side-left">${icon}<span class="side-label">${name}</span>${age}</span>
        ${countBadge}
      </button>`;
    }
    // Grupe (glavna/kategorija) koje su promocija dobijaju puno zlatno isticanje —
    // zvjezdica u traci iznad, cijelo dugme zlatno (kao stara harmonika)
    const age = node.alcoholic ? '<span class="age-restrictor">18+</span>' : '';
    const groupPromoClass = node.promo ? ' promo' : '';
    const childrenHTML = (node.children || []).map(c => this.renderSidebarNode(c)).join('');
    return `<div class="side-group${groupPromoClass}" data-group="${node.id}">
      <button class="side-item parent${groupPromoClass}" onclick="window.menuApp.toggleSidebarGroup('${node.id}', this)">
        <span class="side-left">${icon}<span class="side-label">${name}</span>${age}</span>
        ${countBadge}
        <i class="fas fa-chevron-down side-arrow"></i>
      </button>
      <div class="side-children" id="side-children-${node.id}">${childrenHTML}</div>
    </div>`;
  }

  /* Otvara/zatvara grupu u sidebar-u (accordion ponašanje unutar istog roditelja) */
  toggleSidebarGroup(nodeId, btnEl) {
    const groupEl = btnEl.closest('.side-group');
    if (!groupEl) return;
    const isOpen = groupEl.classList.contains('open');
    const parent = groupEl.parentElement;
    if (parent) {
      parent.querySelectorAll(':scope > .side-group.open').forEach(g => { if (g !== groupEl) g.classList.remove('open'); });
    }
    groupEl.classList.toggle('open', !isOpen);
  }

  /* Klik na "Svi artikli" — prikazuje sve kategorije/artikle odjednom, grupisano po nazivu */
  selectAllItems(btnEl) {
    if (this.searchActive) this.clearSearch();
    this.renderAllItemsGrid();
    this.activateSidebarButton(btnEl);
  }

  /* Klik na konkretnu (list) kategoriju — prikazuje samo njene artikle desno */
  selectSidebarLeaf(nodeId, btnEl) {
    if (this.searchActive) this.clearSearch();
    const node = this.findSidebarNode(this.state.sidebarTree, nodeId);
    if (!node) return;
    const items = this.getItemsForSubcategory(node.itemsOf);
    this.renderContentGrid(node, items);
    this.activateSidebarButton(btnEl);
  }

  /* Zajednička logika nakon izbora stavke u sidebar-u (ručni klik) — NE skroluje stranicu,
     header ostaje uvijek vidljiv, mijenja se samo sadržaj desno */
  activateSidebarButton(btnEl) {
    if (this.elements.categoryTabs) {
      this.elements.categoryTabs.querySelectorAll('.side-item.leaf').forEach(b => b.classList.remove('active'));
    }
    btnEl.classList.add('active');
    if (typeof window._closeMobileDrawer === 'function') window._closeMobileDrawer();
  }

  /* Prikazuje SVE artikle iz cijelog stabla, grupisano po nazivu kategorije/podkategorije */
  renderAllItemsGrid() {
    const container = this.elements.tabContent;
    if (!container) return;
    const sections = [];
    const collect = (nodes) => {
      (nodes || []).forEach(n => {
        if (n.leaf) {
          const items = this.getItemsForSubcategory(n.itemsOf);
          if (items.length > 0) sections.push({ naziv: n.naziv, parentNaziv: n.parentNaziv, items, alcoholic: n.alcoholic, promo: n.promo });
        } else if (n.children) {
          collect(n.children);
        }
      });
    };
    collect(this.state.sidebarTree);
    if (sections.length === 0) {
      container.innerHTML = this.createEmptyState('No items in this category');
      return;
    }
    container.innerHTML = sections.map(s => {
      const age = s.alcoholic ? '<span class="age-restrictor">18+</span>' : '';
      const star = s.promo ? '<span class="promo-star">⭐</span>' : '';
      const name = this.buildSectionTitle(s.naziv, s.parentNaziv, age, star);
      const wrapClass = s.alcoholic ? ' alcohol-frame' : (s.promo ? ' promo-frame' : '');
      return `<div class="grid-section${wrapClass}"><h2 class="grid-title">${name}</h2><div class="items-grid">${this.createItemsHTML(s.items)}</div></div>`;
    }).join('');
  }

  /* Traži čvor po ID-u u cijelom stablu (rekurzivno) */
  findSidebarNode(nodes, id) {
    for (const n of (nodes || [])) {
      if (n.id === id) return n;
      if (n.children) { const found = this.findSidebarNode(n.children, id); if (found) return found; }
    }
    return null;
  }

  /* Gradi naziv sekcije u formatu "Kategorija [18+/⭐] – Podkategorija" (oznaka ide
     odmah poslije Kategorije, tamo gdje se stvarno odnosi, ne na kraju cijelog naziva) */
  buildSectionTitle(naziv, parentNaziv, age, star) {
    const ownName = this.translationManager ? this.translationManager.translateCategory(naziv) : naziv;
    if (!parentNaziv || parentNaziv === naziv) {
      return `${star || ''}${this.sanitizeHtml(ownName)}${age || ''}`;
    }
    const parentName = this.translationManager ? this.translationManager.translateCategory(parentNaziv) : parentNaziv;
    return `${this.sanitizeHtml(parentName)}${star || ''}${age || ''} – ${this.sanitizeHtml(ownName)}`;
  }

  /* Popunjava desni dio (mrežu kartica) za izabranu kategoriju */
  renderContentGrid(node, items) {
    const container = this.elements.tabContent;
    if (!container) return;
    if (!items || items.length === 0) {
      container.innerHTML = this.createEmptyState('No items in this category');
      return;
    }
    const age = node.alcoholic ? '<span class="age-restrictor">18+</span>' : '';
    const star = node.promo ? '<span class="promo-star">⭐</span>' : '';
    const name = this.buildSectionTitle(node.naziv, node.parentNaziv, age, star);
    const wrapClass = node.alcoholic ? ' alcohol-frame' : (node.promo ? ' promo-frame' : '');
    container.innerHTML = `<div class="grid-section${wrapClass}"><h2 class="grid-title">${name}</h2><div class="items-grid">${this.createItemsHTML(items)}</div></div>`;
  }

  /* Kreira hijerarhijski prikaz kada postoje glavne kategorije (STARO — više se ne poziva iz createMainTabs, ostavljeno kao rezerva) */
  createHierarchicalTabs() {
    let tabsCreated = 0;
    this.state.allMainCategories.forEach((glavnaKategorija, index) => {
      const kategorije = this.getSubcategoriesForMain(glavnaKategorija.id);
      if (kategorije.length === 0) return;
      const isActive = index === 0;
      this.createTabButton(glavnaKategorija, isActive, true); 
      this.createTabPanel(glavnaKategorija, kategorije, isActive, true);
      tabsCreated++;
    });
  }

  /* Dohvaća kategorije koje pripadaju glavnoj kategoriji */
  getSubcategoriesForMain(glavnaKategorijaId) { 
    const cats = this.state.allCategories.filter(kat => kat.glavnaKategorijaId === glavnaKategorijaId);
    return cats.filter(kat => {
      const subcats = this.getSubcategoriesForCategory(kat.id);
      return subcats.length > 0;
    });
  }

  /* Dohvaća podkategorije za kategoriju */
  getSubcategoriesForCategory(kategorijaId) { 
    const subcats = this.state.allSubcategories.filter(podkat => podkat.kategorijaId === kategorijaId);
    return subcats.filter(podkat => {
      const items = this.getItemsForSubcategory(podkat.naziv);
      return items.length > 0;
    });
  }

  /* Kreira jednostavan prikaz kada nema glavnih kategorija */
  createFlatTabs() {
    const podkategorijeSSadrzajem = this.state.allSubcategories.filter(podkat => {
      const items = this.getItemsForSubcategory(podkat.naziv);
      return items.length > 0;
    });
    if (podkategorijeSSadrzajem.length === 0) { 
      this.createFallbackWithKategorije(); 
      return; 
    }
    podkategorijeSSadrzajem.forEach((podkategorija, index) => {
      const isActive = index === 0;
      this.createTabButton(podkategorija, isActive, false); 
      this.createTabPanel(podkategorija, null, isActive, false);
    });
  }

  /* Kreira fallback prikaz kada nema podkategorija sa sadržajem */
  createFallbackWithKategorije() {
    const kategorijeSSadrzajem = this.state.allCategories.filter(kat => {
      const items = this.getItemsForSubcategory(kat.naziv);
      return items.length > 0;
    });
    if (kategorijeSSadrzajem.length === 0) { 
      this.showEmptyState(); 
      return; 
    }
    kategorijeSSadrzajem.forEach((kategorija, index) => {
      const isActive = index === 0;
      this.createTabButton(kategorija, isActive, false); 
      this.createTabPanel(kategorija, null, isActive, false);
    });
  }

  /* Kreira gumb za tab kategorije ili podkategorije */
  createTabButton(item, isActive, isMainCategory) {
    const tabButton = document.createElement('button');
    const isPromocija = !isMainCategory && this.isPromotion(item);
    const baseClasses = `tab-button ${isActive ? 'active' : ''}`;
    tabButton.className = isPromocija ? `${baseClasses} promocija-tab` : baseClasses;
    
    // AŽURIRANO: Različita polja za ikone
    let ikonaField, defaultIcon, iconClass;
    if (isMainCategory) {
      ikonaField = 'ikona'; // Glavna kategorija koristi 'ikona'
      defaultIcon = 'fas fa-layer-group';
      iconClass = 'main-category-icon';
    } else {
      ikonaField = 'ikonaKategorije'; // Ostalo koristi 'ikonaKategorije'
      defaultIcon = 'fas fa-tag';
      iconClass = 'category-icon';
    }
    
    const ikonaVal = item[ikonaField];
    const ikonaHTML = ikonaVal && ikonaVal.startsWith('http')
      ? `<img src="${ikonaVal}" alt="${item.naziv}" class="${iconClass}" loading="lazy" />`
      : `<i class="fas ${(ikonaVal && ikonaVal.startsWith('fa-')) ? ikonaVal : defaultIcon}"></i>`;
    
    // AŽURIRANO: Prevedi naziv (RADI ZA SVE - glavne kategorije, kategorije, podkategorije)
    const translatedName = this.translationManager ? this.translationManager.translateCategory(item.naziv) : item.naziv;
    
    tabButton.innerHTML = `${ikonaHTML} ${translatedName}`;
    tabButton.onclick = () => this.switchTab(item.id, tabButton);
    if (this.elements.categoryTabs) { 
      this.elements.categoryTabs.appendChild(tabButton); 
    }
  }

  /* Kreira panel sa sadržajem za tab */
  createTabPanel(item, kategorije, isActive, isHierarchical) {
    const tabPanel = document.createElement('div');
    tabPanel.className = `tab-panel ${isActive ? 'active' : ''}`;
    tabPanel.id = `tab-${item.id}`;
    tabPanel.innerHTML = isHierarchical ? this.createCategoryAccordionContent(kategorije) : this.createSubcategoryContent(item);
    if (this.elements.tabContent) { 
      this.elements.tabContent.appendChild(tabPanel); 
    }
  }

  /* Kreira sadržaj accordion menija za kategorije */
  createCategoryAccordionContent(kategorije) {
    if (!kategorije || kategorije.length === 0) return this.createEmptyState('No items in this category');
    const accordionItems = kategorije.map(kategorija => {
      const podkategorije = this.getSubcategoriesForCategory(kategorija.id);
      return podkategorije.length > 0 ? this.createCategoryAccordionItem(kategorija, podkategorije) : '';
    }).filter(item => item !== '').join('');
    return `<div class="category-accordion">${accordionItems}</div>`;
  }

  /* Provjerava da li je kategorija alkoholna */
  isAlcoholicCategory(kategorija) {
    return !!(kategorija && kategorija.sadrziAlkohol);
  }

  /* Provjerava da li je podkategorija alkoholna */
  isAlcoholicSubcategory(podkategorija) {
    return !!(podkategorija && podkategorija.sadrziAlkohol);
  }

  /* Kreira stavku u accordion meniju za kategoriju */
  createCategoryAccordionItem(kategorija, podkategorije) {
    // AŽURIRANO: Ikona kategorije može biti u 'ikonaKategorije' ili 'ikona' polju
    const _katIkonaVal = kategorija.ikonaKategorije || kategorija.ikona;
    const categoryIcon = _katIkonaVal && _katIkonaVal.startsWith('http')
      ? `<img src="${_katIkonaVal}" alt="${kategorija.naziv}" class="category-icon" loading="lazy" />`
      : `<i class="fas ${(_katIkonaVal && _katIkonaVal.startsWith('fa-')) ? _katIkonaVal : 'fa-folder'}"></i>`;
        
    const totalItems = podkategorije.reduce((sum, podkat) => sum + this.getItemsForSubcategory(podkat.naziv).length, 0);
    const isPromocija = this.isPromotion(kategorija);
    const isAlcoholic = this.isAlcoholicCategory(kategorija);
    const promocijaClass = isPromocija ? ' promocija-subcategory' : '';
    const promocijaButtonClass = isPromocija ? ' promocija-button' : '';
    const ageRestrictorHtml = isAlcoholic ? '<span class="age-restrictor">18+</span>' : '';
    
    // AŽURIRANO: PREVEDI kategoriju
    const translatedName = this.translationManager ? this.translationManager.translateCategory(kategorija.naziv) : kategorija.naziv;
    
    return `<div class="accordion-item${promocijaClass}"><button class="accordion-button${promocijaButtonClass}" onclick="window.menuApp.toggleCategoryAccordion('${kategorija.id}', this)" type="button"><div class="accordion-left">${categoryIcon}<span class="accordion-title">${translatedName}${ageRestrictorHtml}</span></div><span class="item-count">${totalItems}</span><i class="fas fa-chevron-down accordion-arrow"></i></button><div class="accordion-content" id="category-accordion-${kategorija.id}"><div class="subcategory-container">${this.createSubcategoryAccordionContent(podkategorije, kategorija)}</div></div></div>`;
  }

  /* Kreira sadržaj accordion menija za podkategorije */
  createSubcategoryAccordionContent(podkategorije, parentCategory = null) {
    if (!podkategorije || podkategorije.length === 0) return this.createEmptyState('No items in this subcategory');
    const accordionItems = podkategorije.map(podkategorija => {
      const artikli = this.getItemsForSubcategory(podkategorija.naziv);
      return artikli.length > 0 ? this.createSubcategoryAccordionItem(podkategorija, artikli, parentCategory) : '';
    }).filter(item => item !== '').join('');
    return `<div class="subcategory-accordion">${accordionItems}</div>`;
  }

  /* Kreira stavku u accordion meniju za podkategoriju */
  createSubcategoryAccordionItem(podkategorija, artikli, parentCategory = null) {
    // AŽURIRANO: Podkategorija može koristiti 'ikona' ili 'ikonaKategorije'
    const _podIkonaVal = podkategorija.ikona || podkategorija.ikonaKategorije;
    const subcategoryIcon = _podIkonaVal && _podIkonaVal.startsWith('http')
      ? `<img src="${_podIkonaVal}" alt="${podkategorija.naziv}" class="subcategory-icon" loading="lazy" />`
      : `<i class="fas ${(_podIkonaVal && _podIkonaVal.startsWith('fa-')) ? _podIkonaVal : 'fa-tag'}"></i>`;
        
    const itemsHTML = this.createItemsHTML(artikli);
    const hasPromocijaItems = this.isPromotion(podkategorija);
    const isAlcoholic = this.isAlcoholicSubcategory(podkategorija);
    const parentIsAlcoholic = parentCategory ? this.isAlcoholicCategory(parentCategory) : false;
    const ageRestrictorHtml = (isAlcoholic && !parentIsAlcoholic) ? '<span class="age-restrictor">18+</span>' : '';
    const itemsContainer = hasPromocijaItems ? `<div class="promocija-group"><div class="items-container">${itemsHTML}</div></div>` : `<div class="items-container">${itemsHTML}</div>`;
    
    // AŽURIRANO: PREVEDI podkategoriju
    const translatedName = this.translationManager ? this.translationManager.translateCategory(podkategorija.naziv) : podkategorija.naziv;
    
    return `<div class="accordion-item subcategory-item"><button class="accordion-button subcategory-button" onclick="window.menuApp.toggleSubcategoryAccordion('${podkategorija.id}', this)" type="button"><div class="accordion-left">${subcategoryIcon}<span class="accordion-title">${translatedName}${ageRestrictorHtml}</span></div><span class="item-count">${artikli.length}</span><i class="fas fa-chevron-down accordion-arrow"></i></button><div class="accordion-content" id="subcategory-accordion-${podkategorija.id}">${itemsContainer}</div></div>`;
  }

  /* Kreira sadržaj za podkategoriju */
  createSubcategoryContent(item) {
    const itemArtikli = this.getItemsForSubcategory(item.naziv);
    if (itemArtikli.length === 0) return this.createEmptyState('No items in this subcategory');
    const itemsHTML = this.createItemsHTML(itemArtikli);
    const itemsContainer = `<div class="items-container">${itemsHTML}</div>`;
    return this.isPromotion(item) ? `<div class="promocija-group">${itemsContainer}</div>` : itemsContainer;
  }

  /* Otvara/zatvara accordion za kategoriju */
  toggleCategoryAccordion(kategorijaId, buttonElement) {
    const content = document.getElementById(`category-accordion-${kategorijaId}`);
    const arrow = buttonElement.querySelector('.accordion-arrow');
    if (!content || !arrow) return;
    const isCurrentlyActive = buttonElement.classList.contains('active');
    const accordionContainer = buttonElement.closest('.category-accordion');
    this.closeAllAccordions(accordionContainer);
    if (!isCurrentlyActive) this.toggleAccordionState(buttonElement, content, arrow, true);
  }

  /* Otvara/zatvara accordion za podkategoriju */
  toggleSubcategoryAccordion(podkategorijaId, buttonElement) {
    const content = document.getElementById(`subcategory-accordion-${podkategorijaId}`);
    const arrow = buttonElement.querySelector('.accordion-arrow');
    if (!content || !arrow) return;
    const isCurrentlyActive = buttonElement.classList.contains('active');
    const accordionContainer = buttonElement.closest('.subcategory-accordion');
    this.closeAllSubcategoryAccordions(accordionContainer);
    if (!isCurrentlyActive) this.toggleAccordionState(buttonElement, content, arrow, true);
  }

  /* Mijenja stanje accordion elementa */
  toggleAccordionState(button, content, arrow, isOpen) { 
    const action = isOpen ? 'add' : 'remove'; 
    button.classList[action]('active'); 
    content.classList[action]('active'); 
    arrow.classList[action]('rotated'); 
  }

  /* Zatvara sve otvorene accordion elemente */
  closeAllAccordions(container) { 
    const elements = { 
      buttons: container.querySelectorAll('.accordion-button'), 
      contents: container.querySelectorAll('.accordion-content'), 
      arrows: container.querySelectorAll('.accordion-arrow') 
    }; 
    Object.values(elements).forEach(nodeList => nodeList.forEach(element => element.classList.remove('active', 'rotated'))); 
  }

  /* Zatvara sve otvorene podkategorije */
  closeAllSubcategoryAccordions(container) { 
    const elements = { 
      buttons: container.querySelectorAll('.subcategory-button'), 
      contents: container.querySelectorAll('.accordion-content'), 
      arrows: container.querySelectorAll('.accordion-arrow') 
    }; 
    Object.values(elements).forEach(nodeList => nodeList.forEach(element => element.classList.remove('active', 'rotated'))); 
  }

  /* Dohvaća stavke za podkategoriju (samo aktivne) */
  getItemsForSubcategory(podkategorijaNaziv) { 
    const items = this.state.allItems.filter(item => 
      (item.podkategorija === podkategorijaNaziv || item.kategorija === podkategorijaNaziv)
      && item.aktivna !== false
    );
    return items.sort((a, b) => (a.sortOrder || 999) - (b.sortOrder || 999)); 
  }

  /* Kreira HTML za prikaz stavki */
  createItemsHTML(artikli) {
    return artikli.map(item => {
      const imageElement = item.slikaURL ? this.createImageWithFallback(item) : '<div class="item-placeholder"><i class="fas fa-image"></i></div>';
      const priceDisplay = this.currencyCode && this.currencyCode.trim() !== '' ? `${this.currencyCode} ${this.sanitizeHtml(item.cijena)}` : `${this.sanitizeHtml(item.cijena)}`;
      
      // AŽURIRANO: Prevedi naziv i opis artikla korišćenjem odgovarajućih funkcija
      const translatedNaziv = this.translationManager ? 
        this.translationManager.translateItem(item.naziv) : item.naziv;
      
      let translatedDescription = "";
      if (item.opis) {
        translatedDescription = this.translationManager ? 
          this.translationManager.translateDescription(item.opis) : item.opis;
      }
      const translatedOpis2 = item.opis2 ? (this.translationManager ? this.translationManager.translateDescription(item.opis2) : item.opis2) : '';
      const opis2 = translatedOpis2 ? this.sanitizeHtml(translatedOpis2) : ''; return `<div class="item-card">${imageElement}<div class="item-info"><div class="item-name">${this.sanitizeHtml(translatedNaziv)}</div><div class="item-description">${this.sanitizeHtml(translatedDescription)}</div>${opis2 ? `<div class="item-description2">${opis2}</div>` : ''}</div><div class="item-price">${priceDisplay}</div></div>`;
    }).join('');
  }

  /* Kreira sliku sa fallback opcijom */
  createImageWithFallback(item) {
    const translatedNaziv = this.translationManager ? 
      this.translationManager.translateItem(item.naziv) : item.naziv;
    const altText = this.sanitizeHtml(translatedNaziv);
    const imageId = `img-${this._imgPrefix || ''}${item.id || Math.random().toString(36).substr(2, 9)}`;
    setTimeout(() => {
      const imgElement = document.getElementById(imageId);
      if (imgElement) {
        imgElement.addEventListener('click', () => this.openImageModal(item.slikaURL, altText, item));
        imgElement.addEventListener('error', () => { 
          imgElement.style.display = 'none'; 
          const placeholder = imgElement.nextElementSibling; 
          if (placeholder) placeholder.style.display = 'flex'; 
        });
      }
    }, 10);
    return `<div class="item-image-wrapper"><img id="${imageId}" src="${item.slikaURL}" alt="${altText}" class="item-image clickable-image" style="cursor: pointer;" loading="lazy" /><div class="item-placeholder" style="display: none;"><i class="fas fa-image"></i></div><span class="image-zoom-overlay"><i class="fas fa-expand"></i></span></div>`;
  }

  /* Otvara modalni prozor sa slikom */
  openImageModal(imageUrl, altText, item = null) {
    document.body.style.overflow = 'hidden';
    const modal = this.createImageModal(imageUrl, altText, item);
    document.body.appendChild(modal);
    requestAnimationFrame(() => modal.classList.add('modal-visible'));
  }

  /* Kreira modalni prozor za prikaz slike */
  createImageModal(imageUrl, altText, item = null) {
    const modal = document.createElement('div');
    modal.className = 'image-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-label', `Image of ${altText}`);
    modal.addEventListener('click', (e) => { if (e.target === modal) this.closeImageModal(modal); });
    
    const loaderHTML = this.translationManager 
      ? this.translationManager.getModalLoaderHTML() 
      : `<div class="modal-loader"><i class="fas fa-spinner fa-spin"></i><span>Loading image...</span></div>`;
      
    const closeLabel = this.translationManager 
      ? this.translationManager.t('closeImage') 
      : 'Close image';

    // Info panel ispod slike
    let infoHTML = '';
    if (item) {
      const naziv = this.translationManager ? this.translationManager.translateItem(item.naziv) : item.naziv;
      const opis = item.opis ? (this.translationManager ? this.translationManager.translateDescription(item.opis) : item.opis) : '';
      const cijenaVal = item.cijena !== undefined ? parseFloat(item.cijena).toFixed(2) : '';
      const valuta = this.currencyCode && this.currencyCode.trim() !== '' ? this.currencyCode : 'KM';
      const cijena = cijenaVal ? `${valuta} ${cijenaVal}` : '';
      const jedinica = item.jedinicaMjere ? ` / ${item.jedinicaMjere}` : '';
      infoHTML = `
        <div class="modal-info" onclick="event.stopPropagation()">
          <div class="modal-info-naziv">${this.sanitizeHtml(naziv)}</div>
          ${cijena ? `<div class="modal-info-cijena">${cijena}${this.sanitizeHtml(jedinica)}</div>` : ''}
          ${opis ? `<div class="modal-info-opis">${this.sanitizeHtml(opis)}</div>` : ''}${item.opis2 ? `<div class="modal-info-opis2">${this.sanitizeHtml(this.translationManager ? this.translationManager.translateDescription(item.opis2) : item.opis2)}</div>` : ''}
        </div>`;
    }
    
    modal.innerHTML = `
      ${loaderHTML}
      <span class="modal-close" aria-label="${closeLabel}">&times;</span>
      <div class="modal-inner" onclick="event.stopPropagation()">
        <img src="${imageUrl}" alt="${altText}" class="modal-content" />
        ${infoHTML}
      </div>
    `;
    
    const closeButton = modal.querySelector('.modal-close'); 
    closeButton.addEventListener('click', () => this.closeImageModal(modal));
    const img = modal.querySelector('.modal-content'); 
    img.addEventListener('load', () => { 
      const loader = modal.querySelector('.modal-loader'); 
      if (loader) loader.style.display = 'none'; 
    }); 
    img.addEventListener('error', () => this.handleImageError(img));
    
    return modal;
  }

  /* Zatvara modalni prozor sa slikom */
  closeImageModal(modal) { 
    modal.classList.remove('modal-visible'); 
    setTimeout(() => { 
      if (modal.parentElement) document.body.removeChild(modal); 
      document.body.style.overflow = 'auto'; 
    }, 300); 
  }

  /* Prikazuje grešku kada slika ne može biti učitana */
  handleImageError(img) { 
    const modal = img.closest('.image-modal'); 
    const loader = modal.querySelector('.modal-loader'); 
    if (loader) { 
      if (this.translationManager) {
        loader.innerHTML = this.translationManager.getModalErrorHTML();
      } else {
        loader.innerHTML = `<i class="fas fa-exclamation-triangle"></i><span>Failed to load image</span>`;
      }
      loader.style.color = '#999'; 
      loader.style.display = 'block'; 
    } 
  }

  /* Učitava web postavke iz baze */
  async loadWebSettings() {
    try {
      const webPostavke = await this.getWebSettings();
      if (webPostavke) {
        if (webPostavke.currencyCode !== undefined) { 
          this.currencyCode = webPostavke.currencyCode || ''; 
        } else { 
          this.currencyCode = ''; 
        }
        if (webPostavke.pageTitle && webPostavke.pageTitle.trim() !== '') {
          document.title = webPostavke.pageTitle.trim();
        }
        this.applyBrandTheme(webPostavke);
        await Promise.all([
          this.loadLogo(webPostavke.logoURL), 
          Promise.resolve(this.loadHeroContent(webPostavke)), 
          Promise.resolve(this.loadFooter(webPostavke))
        ]);
      } else { 
        this.currencyCode = ''; 
        this.loadHeroContent(null); 
      }
    } catch (error) { 
      console.error('Error loading web settings:', error); 
      this.currencyCode = ''; 
      this.loadHeroContent(null); 
    }
  }

  /* Dohvaća web postavke iz Firestore-a */
  async getWebSettings() { 
    try { 
      const snapshot = await getDocs(collection(db, "web-postavke")); 
      return snapshot.empty ? null : { id: snapshot.docs[0].id, ...snapshot.docs[0].data() }; 
    } catch (error) { 
      console.error("Error loading web settings:", error); 
      return null; 
    } 
  }

  /* Učitava logo web stranice */
  async loadLogo(logoURL) {
    if (!logoURL || !this.elements.logoContainer || !this.elements.siteLogo) return;
    return new Promise((resolve) => {
      this.elements.siteLogo.onload = () => { 
        this.elements.logoContainer.style.display = 'block'; 
        resolve(); 
      };
      this.elements.siteLogo.onerror = () => { 
        this.elements.logoContainer.style.display = 'none'; 
        resolve(); 
      };
      this.elements.siteLogo.src = logoURL;
    });
  }

  /* Učitava hero sekciju iz Firebase postavki */
  loadHeroContent(webPostavke) {
    const heroLoading = document.querySelector('.hero-loading');
    if (heroLoading) heroLoading.classList.add('hidden');

    if (!webPostavke) return;

    // Sačuvaj Firebase vrijednosti na app objektu (za translation manager)
    this.heroTitleDB = webPostavke.heroTitle || '';
    this.heroSubtitleDB = webPostavke.heroSubtitle || '';

    // Primijeni odmah ako je aktivan jezik 'sr' (default)
    const currentLang = this.translationManager?.currentLanguage || 'sr';
    if (currentLang === 'sr') {
      const titleEl = document.getElementById('heroTitle');
      const subtitleEl = document.getElementById('heroSubtitle');
      if (titleEl && this.heroTitleDB) {
        titleEl.textContent = this.heroTitleDB;
        titleEl.style.display = 'block';
      }
      if (subtitleEl && this.heroSubtitleDB) {
        subtitleEl.textContent = this.heroSubtitleDB;
        subtitleEl.style.display = 'block';
      }
    }
  }

  /* Učitava footer sekciju */
  loadFooter(webPostavke) { 
    if (!this.elements.siteFooter) return; 
    if (webPostavke && webPostavke.footerEnabled) this.displayFooter(webPostavke); 
    else { this.elements.siteFooter.style.display = 'none'; document.body.style.paddingBottom = ''; }
  }

  /* Primjenjuje prilagođenu boju, font i pozadinu ako su postavljeni u Admin panelu.
     Ako nisu postavljeni (prazno/nepostojeće), ostaju podrazumijevane vrijednosti
     iz index-styles.css — ništa se ne mijenja. */
  applyBrandTheme(webPostavke) {
    if (!webPostavke) return;
    const root = document.documentElement.style;

    if (webPostavke.brandColor && /^#[0-9A-Fa-f]{6}$/.test(webPostavke.brandColor)) {
      const hex = webPostavke.brandColor;
      const rgb = this.hexToRgb(hex);
      root.setProperty('--gold-accent', hex);
      root.setProperty('--gold-accent-rgb', `${rgb.r}, ${rgb.g}, ${rgb.b}`);
      root.setProperty('--gold-dark', this.shadeColor(hex, -22));
      root.setProperty('--gold-darker', this.shadeColor(hex, -42));
      root.setProperty('--gold-medium-dark', this.shadeColor(hex, -12));
      root.setProperty('--gold-light', this.shadeColor(hex, 20));
      root.setProperty('--gold-lighter', this.shadeColor(hex, 15));
      root.setProperty('--gold-pale', this.shadeColor(hex, 55));
      root.setProperty('--gold-pale-lighter', this.shadeColor(hex, 85));
      root.setProperty('--gold-text-price', this.shadeColor(hex, -25));
      root.setProperty('--primary-color', hex);
      root.setProperty('--accent-color', this.shadeColor(hex, -22));
      root.setProperty('--text-light', hex);
      // Napomena: --gold-star i crvene (18+) boje se NAMJERNO ne diraju —
      // ostaju fiksne bez obzira na izabranu brend boju.
    }

    if (webPostavke.brandFont && webPostavke.brandFont.trim() !== '') {
      const fontName = webPostavke.brandFont.trim();
      this.ensureGoogleFontLoaded(fontName);
      root.setProperty('--font-family-base', `'${fontName}', 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif`);
    } else {
      // Font nije izabran (Podrazumijevani) — ukloni ranije primijenjeni font da se vrati Segoe UI iz CSS-a
      root.removeProperty('--font-family-base');
    }

    // Pozadina — bira se između DVA unaprijed dizajnirana, bezbjedna seta varijabli
    // (tamni/svijetli), umjesto slobodnog miješanja, da tekst uvijek ostane čitljiv.
    if (webPostavke.backgroundColor && /^#[0-9A-Fa-f]{6}$/.test(webPostavke.backgroundColor)) {
      const bgHex = webPostavke.backgroundColor;
      const bgRgb = this.hexToRgb(bgHex);
      const isLight = webPostavke.backgroundMode === 'light';

      root.setProperty('--background-dark', bgHex);

      if (isLight) {
        root.setProperty('--bg-light', this.shadeColor(bgHex, -6));
        root.setProperty('--text-color', '#2C2C2C');
        root.setProperty('--text-muted', '#5a5a5a');
        root.setProperty('--glass-bg', 'rgba(255, 255, 255, 0.85)');
        root.setProperty('--glass-bg-light', 'rgba(255, 255, 255, 0.7)');
        root.setProperty('--item-card-bg', 'rgba(240, 240, 245, 0.9)');
        root.setProperty('--sidebar-bg', 'linear-gradient(180deg, rgba(250,247,240,.95), rgba(240,233,216,.95))');
      } else {
        root.setProperty('--bg-light', this.shadeColor(bgHex, 12));
        root.setProperty('--text-color', '#F2E9D8');
        root.setProperty('--text-muted', '#E6D5B8');
        root.setProperty('--glass-bg', `rgba(${bgRgb.r}, ${bgRgb.g}, ${bgRgb.b}, 0.85)`);
        root.setProperty('--glass-bg-light', `rgba(${bgRgb.r}, ${bgRgb.g}, ${bgRgb.b}, 0.75)`);
        root.setProperty('--item-card-bg', 'rgba(51, 65, 85, 0.8)');
        root.setProperty('--sidebar-bg', 'linear-gradient(180deg, rgba(31,31,31,.88), rgba(20,20,20,.88))');
      }
    }

    // Čuva primijenjenu temu u browseru — sledeći put se primjenjuje ODMAH
    // (sinhrono, prije prikaza stranice), bez čekanja na odgovor sa Firebase-a
    try {
      localStorage.setItem('brandTheme_Du47EL7e', JSON.stringify({
        brandColor: webPostavke.brandColor || '',
        brandFont: webPostavke.brandFont || '',
        backgroundMode: webPostavke.backgroundMode || 'dark',
        backgroundColor: webPostavke.backgroundColor || ''
      }));
    } catch (e) { /* localStorage nedostupan (npr. privatni režim) — nije kritično */ }
  }

  /* Pretvara HEX boju (#rrggbb) u {r,g,b} objekat */
  hexToRgb(hex) {
    const clean = hex.replace('#', '');
    return {
      r: parseInt(clean.substring(0, 2), 16),
      g: parseInt(clean.substring(2, 4), 16),
      b: parseInt(clean.substring(4, 6), 16)
    };
  }

  /* Posvjetljuje (pozitivan procenat) ili potamnjuje (negativan procenat) HEX boju */
  shadeColor(hex, percent) {
    const clean = hex.replace('#', '');
    let r = parseInt(clean.substring(0, 2), 16);
    let g = parseInt(clean.substring(2, 4), 16);
    let b = parseInt(clean.substring(4, 6), 16);
    const adjust = (c) => {
      const delta = percent < 0 ? c : (255 - c);
      const val = Math.round(c + delta * percent / 100);
      return Math.min(255, Math.max(0, val));
    };
    r = adjust(r); g = adjust(g); b = adjust(b);
    return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');
  }

  /* Učitava Google Font preko <link> taga, samo jednom po fontu (provjerava da li već postoji) */
  ensureGoogleFontLoaded(fontName) {
    const id = 'brand-google-font-' + fontName.replace(/\s+/g, '-').toLowerCase();
    if (document.getElementById(id)) return;
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(fontName)}:wght@400;600;700;800&display=swap`;
    document.head.appendChild(link);
  }

  /* Prikazuje footer sa socijalnim linkovima */
  displayFooter(postavke) {
    const text = (postavke.footerText || '').trim();
    if (this.elements.footerText) {
      this.elements.footerText.textContent = text;
      this.elements.footerText.style.display = text ? 'inline-flex' : 'none';
    }
    if (this.elements.siteFooter) {
      this.elements.siteFooter.classList.toggle('has-footer-text', !!text);
    }
    const socialLinks = [ 
      { element: this.elements.instagramLink, url: postavke.instagramUrl, name: 'Instagram' }, 
      { element: this.elements.facebookLink, url: postavke.facebookUrl, name: 'Facebook' }, 
      { element: this.elements.youtubeLink, url: postavke.youtubeUrl, name: 'YouTube' },
      { element: this.elements.twitterLink, url: postavke.twitterUrl, name: 'X' },
      { element: this.elements.tiktokLink, url: postavke.tiktokUrl, name: 'TikTok' }
    ];
    socialLinks.forEach(({ element, url, name }) => { 
      if (element) { 
        element.style.display = url ? 'inline-flex' : 'none';
        if (url) element.href = url; 
      } 
    });
    this.elements.siteFooter.style.display = 'block';
    /* Uskladi razmak na dnu stranice sa stvarnom visinom footera
       (npr. duži Wifi tekst koji se prelomi u 2 reda na uskom ekranu) */
    requestAnimationFrame(() => {
      const h = this.elements.siteFooter.offsetHeight;
      if (h) document.body.style.paddingBottom = (h + 14) + 'px';
    });
  }

  /* Postavlja real-time listenere za ažuriranje podataka */
  setupRealTimeUpdates() {
    this.createCollectionListener('glavne-kategorije', 'allMainCategories', 'glavneKategorije');
    this.createCollectionListener('kategorije', 'allCategories', 'kategorije');
    this.createCollectionListener('podkategorije', 'allSubcategories', 'podkategorije');
    this.createCollectionListener('meni', 'allItems', 'artikli');
    this.setupWebPostavkeListener();
  }

  /* Kreira listener za pojedinu kolekciju */
  createCollectionListener(collectionName, stateProperty, loadedStateKey) {
    const handleSnapshot = (snapshot) => {
      this.state[stateProperty] = [];
      snapshot.forEach((doc) => {
        const data = doc.data(); 
        const item = { id: doc.id, ...data, sortOrder: data.sortOrder || 999 };
        if (collectionName === 'kategorije') item.glavnaKategorijaId = data.glavnaKategorijaId || null;
        if (collectionName === 'podkategorije') item.kategorijaId = data.kategorijaId || null;
        this.state[stateProperty].push(item);
      });
      if (stateProperty !== 'allItems') this.state[stateProperty].sort((a, b) => (a.sortOrder || 999) - (b.sortOrder || 999));
      this.state.loadedStates[loadedStateKey] = true; 
      this.scheduleUpdate();
    };
    onSnapshot(query(collection(db, collectionName), orderBy("sortOrder", "asc")), handleSnapshot, () => onSnapshot(collection(db, collectionName), handleSnapshot));
  }

  /* Postavlja listener za web postavke */
  setupWebPostavkeListener() {
    onSnapshot(collection(db, "web-postavke"), (snapshot) => {
      if (!snapshot.empty) {
        const postavke = snapshot.docs[0].data(); 
        const newCurrencyCode = postavke.currencyCode || '';
        if (newCurrencyCode !== this.currencyCode) { 
          this.currencyCode = newCurrencyCode; 
          this.scheduleUpdate(); 
        }
        this.applySearchSetting(!!postavke.prikaziPretragu);
        if (postavke.pageTitle && postavke.pageTitle.trim() !== '') {
          document.title = postavke.pageTitle.trim();
        }
        this.applyBrandTheme(postavke);
        Promise.all([
          this.loadLogo(postavke.logoURL), 
          Promise.resolve(this.loadHeroContent(postavke)), 
          Promise.resolve(this.loadFooter(postavke))
        ]);
      } else { 
        this.currencyCode = ''; 
        this.applySearchSetting(false);
        this.loadHeroContent(null); 
        this.loadFooter(null); 
      }
    });
  }

  /* Planira ažuriranje UI-a kada se podaci promijene */
  scheduleUpdate() { 
    if (this.state.updateTimeout) clearTimeout(this.state.updateTimeout); 
    this.state.updateTimeout = setTimeout(() => { 
      const { kategorije, podkategorije, artikli } = this.state.loadedStates; 
      if (kategorije && podkategorije && artikli && !this.state.isUpdating) { 
        this.createMainTabs(); 
      } 
    }, 100); 
  }

  /* Inicijalizira dodatne UI funkcionalnosti */
  initUIFeatures() { 
    this.initScrollToTop(); 
    this.initMobileOptimizations(); 
    this.initKeyboardSupport(); 
    this.initSearch(); 
  }

  /* ===== PRETRAGA ARTIKALA ===== */
  /* Uključuje se / isključuje iz admin panela (web-postavke.prikaziPretragu) */
  initSearch() {
    const { searchInput, searchClear } = this.elements;
    if (!searchInput || this._searchReady) return;
    this._searchReady = true;
    this._searchTimer = null;
    this.updateSearchTexts();
    const run = () => { clearTimeout(this._searchTimer); this.runSearch(); };
    searchInput.addEventListener('input', () => {
      this.toggleSearchClear();
      clearTimeout(this._searchTimer);
      /* Mali odmak da se ne iscrtava pri svakom slovu na sporijim telefonima */
      this._searchTimer = setTimeout(() => this.runSearch(), 120);
    });
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); run(); searchInput.blur(); }   /* sakriva tastaturu na mobitelu */
      if (e.key === 'Escape') { e.preventDefault(); this.clearSearch(); }
    });
    if (searchClear) searchClear.addEventListener('click', () => { this.clearSearch(); searchInput.focus(); });
  }

  /* Placeholder i dugme "obriši" u aktivnom jeziku */
  updateSearchTexts() {
    const { searchInput, searchClear } = this.elements;
    const tm = this.translationManager;
    if (searchInput) {
      const ph = tm ? tm.t('searchPlaceholder', 'Pretraži artikle...') : 'Pretraži artikle...';
      searchInput.placeholder = ph;
      searchInput.setAttribute('aria-label', ph);
    }
    if (searchClear) {
      const c = tm ? tm.t('searchClear', 'Obriši pretragu') : 'Obriši pretragu';
      searchClear.setAttribute('aria-label', c);
    }
  }

  /* Prikazuje ili sakriva polje za pretragu prema postavci iz admin panela */
  applySearchSetting(enabled) {
    this.searchEnabled = !!enabled;
    const { searchBox } = this.elements;
    if (searchBox) searchBox.style.display = this.searchEnabled ? '' : 'none';
    if (!this.searchEnabled) this.clearSearch();
  }

  toggleSearchClear() {
    const { searchInput, searchClear } = this.elements;
    if (searchClear) searchClear.style.display = searchInput && searchInput.value ? 'flex' : 'none';
  }

  /* Briše tekst i vraća uobičajeni prikaz menija */
  clearSearch() {
    const { searchInput } = this.elements;
    if (searchInput) searchInput.value = '';
    this.toggleSearchClear();
    clearTimeout(this._searchTimer);
    this.runSearch();
  }

  /* Tekst bez velikih slova i kvačica (č ć š ž đ), da "cokolada" nađe "Čokolada" */
  normalizeSearch(text) {
    return (text == null ? '' : String(text))
      .toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, ' ').trim();
  }

  /* Riječi iz upita; kod dužih riječi se odbija zadnje slovo (kafa → kaf pronalazi i kafe) */
  searchTokens(query) {
    return this.normalizeSearch(query).split(' ').filter(Boolean).map(t => t.length > 3 ? t.slice(0, -1) : t);
  }

  /* Pokreće pretragu za trenutni tekst; prazan tekst vraća običan prikaz */
  runSearch() {
    const { searchInput, searchResults, tabContent } = this.elements;
    if (!searchResults) return;
    const q = this.searchEnabled && searchInput ? searchInput.value : '';
    const tokens = this.searchTokens(q);
    const active = tokens.length > 0;
    this.searchActive = active;
    document.body.classList.toggle('searching', active);
    if (tabContent) tabContent.style.display = active ? 'none' : '';
    searchResults.style.display = active ? '' : 'none';
    if (!active) { searchResults.innerHTML = ''; return; }
    this.renderSearchResults(q.trim(), tokens);
  }

  /* Skuplja podkategorije koje imaju artikle koji odgovaraju upitu */
  collectSearchGroups(tokens) {
    const st = this.state, tm = this.translationManager;
    const tc = (n) => (tm && n) ? tm.translateCategory(n) : n;
    const ti = (n) => (tm && n) ? tm.translateItem(n) : n;
    const td = (n) => (tm && n) ? tm.translateDescription(n) : n;
    const groups = [];
    const addGroup = (podkat, kat, glavna) => {
      const items = this.getItemsForSubcategory(podkat.naziv);
      if (!items.length) return;
      const ctx = this.normalizeSearch([podkat.naziv, tc(podkat.naziv), kat && kat.naziv, kat && tc(kat.naziv), glavna && glavna.naziv, glavna && tc(glavna.naziv)].filter(Boolean).join(' '));
      const hits = items.filter(it => {
        const hay = ctx + ' ' + this.normalizeSearch([it.naziv, ti(it.naziv), it.opis, td(it.opis), it.opis2, td(it.opis2)].filter(Boolean).join(' '));
        return tokens.every(t => hay.includes(t));
      });
      if (hits.length) groups.push({ podkat, kat, glavna, items: hits });
    };
    if (st.allMainCategories.length > 0) {
      st.allMainCategories.forEach(g => this.getSubcategoriesForMain(g.id).forEach(k =>
        this.getSubcategoriesForCategory(k.id).forEach(p => addGroup(p, k, g))));
    } else {
      const subs = st.allSubcategories.filter(p => this.getItemsForSubcategory(p.naziv).length > 0);
      if (subs.length) subs.forEach(p => addGroup(p, st.allCategories.find(k => k.id === p.kategorijaId) || null, null));
      else st.allCategories.forEach(k => addGroup(k, null, null));
    }
    return groups;
  }

  /* Iscrtava rezultate pretrage, grupisane po kategoriji, istim karticama kao i meni */
  renderSearchResults(query, tokens) {
    const { searchResults } = this.elements;
    const tm = this.translationManager;
    const tc = (n) => (tm && n) ? tm.translateCategory(n) : n;
    const groups = this.collectSearchGroups(tokens);
    if (!groups.length) {
      const label = tm ? tm.t('searchNoResults', 'Nema rezultata za') : 'Nema rezultata za';
      searchResults.innerHTML = `<div class="search-empty"><i class="fas fa-search"></i><p>${this.sanitizeHtml(label)} „${this.sanitizeHtml(query)}“</p></div>`;
      return;
    }
    this._imgPrefix = 's-';   /* da se ID slika ne sudara sa slikama iz sakrivenog menija */
    const html = groups.map(({ podkat, kat, glavna, items }) => {
      const iconVal = podkat.ikona || podkat.ikonaKategorije;
      const icon = iconVal && iconVal.startsWith('http')
        ? `<img src="${this.sanitizeHtml(iconVal)}" alt="" />`
        : `<i class="fas ${(iconVal && iconVal.startsWith('fa-')) ? iconVal : 'fa-tag'}"></i>`;
      const path = [glavna && tc(glavna.naziv), kat && kat.id !== podkat.id && tc(kat.naziv)].filter(Boolean).join(' › ');
      const age = (this.isAlcoholicSubcategory(podkat) || (kat && kat.id !== podkat.id && this.isAlcoholicCategory(kat))) ? '<span class="age-restrictor">18+</span>' : '';
      return `<section class="search-group"><div class="search-group-head"><span class="sg-icon">${icon}</span><div class="sg-titles">${path ? `<span class="sg-path">${this.sanitizeHtml(path)}</span>` : ''}<span class="sg-name">${this.sanitizeHtml(tc(podkat.naziv))}</span></div>${age}<span class="sg-count">${items.length}</span></div><div class="items-container">${this.createItemsHTML(items)}</div></section>`;
    }).join('');
    this._imgPrefix = '';
    searchResults.innerHTML = html;
  }


  /* Inicijalizira scroll-to-top funkcionalnost */
  initScrollToTop() {
    if (!this.elements.scrollToTop) return; 
    let ticking = false;
    const updateScrollButton = () => { 
      this.elements.scrollToTop.classList.toggle('visible', window.pageYOffset > 300); 
      ticking = false; 
    };
    window.addEventListener('scroll', () => { 
      if (!ticking) { 
        requestAnimationFrame(updateScrollButton); 
        ticking = true; 
      } 
    }, { passive: true });
    const scrollToTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });
    this.elements.scrollToTop.addEventListener('click', scrollToTop);
    this.elements.scrollToTop.addEventListener('keydown', (e) => { 
      if (e.key === 'Enter' || e.key === ' ') { 
        e.preventDefault(); 
        scrollToTop(); 
      } 
    });
  }

  /* Inicijalizira optimizacije za mobilne uređaje */
  initMobileOptimizations() {
    const touchFeedback = {
      start: (e) => { 
        const tabButton = e.target.closest('.tab-button'); 
        if (tabButton) tabButton.style.backgroundColor = 'rgba(0,0,0,0.1)'; 
      },
      end: (e) => { 
        const tabButton = e.target.closest('.tab-button'); 
        if (tabButton) tabButton.style.backgroundColor = ''; 
      }
    };
    document.addEventListener('touchstart', touchFeedback.start, { passive: true });
    document.addEventListener('touchend', touchFeedback.end, { passive: true });
  }

  /* Inicijalizira podršku za tipkovnicu */
  initKeyboardSupport() {
    document.addEventListener('keydown', (e) => {
      const modal = document.querySelector('.image-modal.modal-visible');
      if (modal && e.key === 'Escape') { 
        e.preventDefault(); 
        this.closeImageModal(modal); 
      }
    });
  }

  /* Mijenja aktivni tab */
  switchTab(categoryId, clickedButton) {
    document.querySelectorAll('.tab-button, .tab-panel').forEach(element => element.classList.remove('active'));
    clickedButton.classList.add('active');
    const targetPanel = document.getElementById(`tab-${categoryId}`);
    if (targetPanel) targetPanel.classList.add('active');
  }

  /* Sanitizira HTML tekst */
  sanitizeHtml(text) { 
    if (!text) return ''; 
    const div = document.createElement('div'); 
    div.textContent = text; 
    return div.innerHTML; 
  }

  /* Čisti kontejnere za tabove i sadržaj */
  clearContainers() { 
    if (this.elements.categoryTabs) this.elements.categoryTabs.innerHTML = ''; 
    if (this.elements.tabContent) this.elements.tabContent.innerHTML = ''; 
  }

  /* Kreira HTML za prazan prikaz */
  createEmptyState(message) {
    if (this.translationManager) {
      return this.translationManager.getEmptyStateHTML('category');
    }
    return `<div class="empty-state"><i class="fas fa-box-open"></i><h3>${message}</h3><p>We'll be adding new products soon</p></div>`;
  }

  /* Prikazuje prazan prikaz kada nema stavki */
  showEmptyState() {
    this.clearContainers();
    if (this.elements.tabContent) {
      if (this.translationManager) {
        this.elements.tabContent.innerHTML = this.translationManager.getEmptyStateHTML('menu');
      } else {
        this.elements.tabContent.innerHTML = `<div class="empty-state"><i class="fas fa-utensils"></i><h3>Menu will be available soon</h3><p>We're working on preparing our menu</p></div>`;
      }
    }
  }

  /* Prikazuje poruku o grešci */
  showError() {
    this.clearContainers();
    if (this.elements.tabContent) {
      if (this.translationManager) {
        this.elements.tabContent.innerHTML = this.translationManager.getEmptyStateHTML('error');
      } else {
        this.elements.tabContent.innerHTML = `<div class="empty-state"><i class="fas fa-exclamation-triangle"></i><h3>Loading error</h3><p>Please try again later</p></div>`;
      }
    }
  }

  /* Provjerava je li stavka promocija */
  isPromotion(item) { 
    return !!(item && item.specijalnaPonuda);
  }
}

/* Inicira aplikaciju nakon učitavanja DOM-a */
document.addEventListener('DOMContentLoaded', () => {
  if (document.getElementById('categoryTabs')) { 
    window.menuApp = new MenuApp(); 
  }
});