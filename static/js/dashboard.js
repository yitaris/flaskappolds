// Global variables
let allData = [];
let chartInstance = null;
let sequenceChartInstance = null;
let globalData = null; // Store fetched data globally
let currentPage = 'home';
let homeShiftCharts = {
    '1. Vardiya': null,
    '2. Vardiya': null,
    '3. Vardiya': null
};
const HOME_SHIFT_COLORS = {
    '1. Vardiya': '#1d4ed8',
    '2. Vardiya': '#10b981',
    '3. Vardiya': '#f97316'
};

// Register Chart.js datalabels plugin when available
document.addEventListener('DOMContentLoaded', function () {
    if (typeof Chart !== 'undefined' && typeof ChartDataLabels !== 'undefined') {
        Chart.register(ChartDataLabels);
    }
});

// Helper function to parse datetime strings - prioritize DD.MM.YYYY HH:MM:SS format
function parseDateTime(dateTimeStr) {
    if (!dateTimeStr) return null;

    const str = String(dateTimeStr).trim();

    // First priority: Try parsing DD.MM.YYYY HH:MM:SS format (our standard format)
    const parts = str.match(/(\d{2})\.(\d{2})\.(\d{4})\s+(\d{2}):(\d{2}):(\d{2})/);
    if (parts) {
        const [, day, month, year, hour, minute, second] = parts;
        const date = new Date(year, month - 1, day, hour, minute, second);
        if (!isNaN(date.getTime())) {
            return date;
        }
    }

    // Second priority: Try parsing DD.MM.YYYY HH:MM format
    const parts2 = str.match(/(\d{2})\.(\d{2})\.(\d{4})\s+(\d{2}):(\d{2})/);
    if (parts2) {
        const [, day, month, year, hour, minute] = parts2;
        const date = new Date(year, month - 1, day, hour, minute, 0);
        if (!isNaN(date.getTime())) {
            return date;
        }
    }

    // Fallback: Try parsing as ISO date (for date inputs)
    const date = new Date(str);
    if (!isNaN(date.getTime())) {
        return date;
    }

    return null;
}

document.addEventListener('DOMContentLoaded', function () {
    const menuItems = document.querySelectorAll('.menu-item');
    const mainContent = document.getElementById('main-content');
    const sidebar = document.getElementById('sidebar');
    const sidebarToggle = document.getElementById('sidebar-toggle');

    // Sidebar toggle functionality
    if (sidebarToggle) {
        // Set initial icon and position based on sidebar state
        const updateToggleState = () => {
            const icon = sidebarToggle.querySelector('i');
            if (sidebar.classList.contains('collapsed')) {
                icon.className = 'bi bi-list';
                sidebarToggle.classList.remove('sidebar-open');
            } else {
                icon.className = 'bi bi-x-lg';
                sidebarToggle.classList.add('sidebar-open');
            }
        };

        updateToggleState();

        sidebarToggle.addEventListener('click', (e) => {
            e.stopPropagation();
            sidebar.classList.toggle('collapsed');
            updateToggleState();
        });
    }

    function loadPage(pageName) {
        currentPage = pageName;
        fetch(`/pages/${pageName}`)
            .then(res => res.text())
            .then(html => {
                mainContent.innerHTML = html;

                // Re-initialize event listeners after page load
                if (pageName === 'home') {
                    initializeHomePage();
                } else if (pageName === 'table') {
                    initializeTablePage();
                } else if (pageName === 'selectivity') {
                    initializeSelectivityPage();
                } else if (pageName === 'my-data') {
                    initializeMyDataPage();
                }
            })
            .catch(err => console.error(err));
    }

    // Sidebar item click
    menuItems.forEach(item => {
        item.addEventListener('click', () => {
            // Aktif class yönetimi
            menuItems.forEach(i => i.classList.remove('active'));
            item.classList.add('active');

            const target = item.dataset.target;
            loadPage(target);
        });
    });

    // Global fetch button in sidebar
    const globalFetchBtn = document.getElementById('global-fetch-btn');
    if (globalFetchBtn) {
        globalFetchBtn.addEventListener('click', fetchGlobalData);
    }

    // Sayfa açıldığında default page
    loadPage('home');

    function initializeHomePage() {
        currentPage = 'home';
        const timeIntervalFilter = document.getElementById('time-interval-filter');
        const dayFilter = document.getElementById('day-filter');
        const resetFiltersBtn = document.getElementById('reset-filters');

        if (timeIntervalFilter) {
            timeIntervalFilter.addEventListener('change', updateChart);
        }

        if (dayFilter) {
            dayFilter.addEventListener('change', updateChart);
        }

        if (resetFiltersBtn) {
            resetFiltersBtn.addEventListener('click', () => {
                if (timeIntervalFilter) timeIntervalFilter.value = 'all';
                if (dayFilter) dayFilter.value = 'all';
                updateChart();
            });
        }

        // Print button
        const printBtn = document.getElementById('print-charts-btn');
        if (printBtn) {
            printBtn.addEventListener('click', printCharts);
        }

        // Chart height controls
        setupChartHeightControl('sequence-chart-height', 'sequence-chart-container', 'sequence-chart-height-value', 'sequenceChartHeight');

        // If we have global data, update the page
        if (globalData) {
            allData = globalData.data || [];
            populateDayFilter(allData);
            updateChart();

            // Fetch sequence data if dates are available
            const startDate = document.getElementById('global-start-date')?.value;
            const endDate = document.getElementById('global-end-date')?.value;
            if (startDate && endDate) {
                fetchSequenceData(startDate, endDate);
            }
        }
    }

    function setupChartHeightControl(sliderId, containerId, valueDisplayId, storageKey) {
        const slider = document.getElementById(sliderId);
        const container = document.getElementById(containerId);
        const valueDisplay = document.getElementById(valueDisplayId);

        if (!slider || !container || !valueDisplay) return;

        // Load saved height from localStorage
        const savedHeight = localStorage.getItem(storageKey);
        if (savedHeight) {
            const height = parseInt(savedHeight);
            slider.value = height;
            container.style.height = height + 'px';
            valueDisplay.textContent = height + 'px';
        }

        // Update height when slider changes
        slider.addEventListener('input', (e) => {
            const height = parseInt(e.target.value);
            container.style.height = height + 'px';
            valueDisplay.textContent = height + 'px';

            // Save to localStorage
            localStorage.setItem(storageKey, height.toString());

            // Resize chart if it exists
            if (sliderId === 'selectivity-chart-height' && chartInstance) {
                chartInstance.resize();
            } else if (sliderId === 'sequence-chart-height' && sequenceChartInstance) {
                sequenceChartInstance.resize();
            }
        });
    }

    async function fetchGlobalData(forceFetch = false) {
        const startDateInput = document.getElementById('global-start-date');
        const endDateInput = document.getElementById('global-end-date');

        const startDate = startDateInput?.value;
        const endDate = endDateInput?.value;

        if (!startDate || !endDate) {
            alert('Başlangıç ve bitiş tarihini girin!');
            return;
        }

        // Validate date range
        const startDateObj = new Date(startDate);
        const endDateObj = new Date(endDate);

        if (isNaN(startDateObj.getTime()) || isNaN(endDateObj.getTime())) {
            alert('Geçersiz tarih formatı!');
            return;
        }

        if (endDateObj < startDateObj) {
            alert('Bitiş tarihi başlangıç tarihinden önce olamaz!');
            return;
        }

        // Check if data exists in localStorage
        if (!forceFetch) {
            const cachedData = getCachedData(startDate, endDate);
            if (cachedData) {
                updateCacheStatus(true, new Date(cachedData.savedAt));
                loadCachedData(cachedData, startDate, endDate);
                return;
            } else {
                updateCacheStatus(false);
            }
        } else {
            updateCacheStatus(false);
        }

        try {
            // Show loading indicator
            const fetchBtn = document.getElementById('global-fetch-btn');
            const originalText = fetchBtn?.innerHTML;
            if (fetchBtn) {
                fetchBtn.disabled = true;
                fetchBtn.innerHTML = '<i class="bi bi-hourglass-split"></i> Yükleniyor...';
            }

            const response = await fetch('/fetch-data', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ start_date: startDate, end_date: endDate })
            });

            const text = await response.text();
            let result;
            try {
                result = JSON.parse(text);
            } catch (err) {
                console.error("JSON parse hatası:", err);
                alert('JSON parse hatası!');
                if (fetchBtn) {
                    fetchBtn.disabled = false;
                    fetchBtn.innerHTML = originalText;
                }
                return;
            }

            if (!result.data || !Array.isArray(result.data) || result.data.length === 0) {
                alert('Veri bulunamadı!');
                if (fetchBtn) {
                    fetchBtn.disabled = false;
                    fetchBtn.innerHTML = originalText;
                }
                return;
            }

            // Store globally
            globalData = result;

            allData = globalData.data;
            // Fetch sequence data
            let sequenceData = null;
            try {
                const seqResponse = await fetch('/fetch-sequence-data', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ start_date: startDate, end_date: endDate })
                });
                const seqText = await seqResponse.text();
                const seqResult = JSON.parse(seqText);
                if (seqResult.data && Array.isArray(seqResult.data)) {
                    sequenceData = seqResult.data;
                    updateSequenceChart(sequenceData);
                }
            } catch (err) {
                console.error('Sequence data çekme hatası:', err);
            }

            // Automatically save to localStorage
            saveDataToCache(startDate, endDate, result, sequenceData);
            updateCacheStatus(true, new Date());

            // Update current selectivity in sidebar
            const selectivityValue = document.getElementById('current-selectivity-value');
            const selectivityDiv = document.getElementById('sidebar-selectivity');
            if (selectivityValue && result.selectivity !== undefined) {
                selectivityValue.textContent = result.selectivity;
                if (selectivityDiv) selectivityDiv.style.display = 'block';
            }

            // Enable save button and update date range display
            updateSaveDataButton(startDate, endDate);

            // Always populate day filter when data is fetched (for home page)
            populateDayFilter(allData);

            // Update current page
            if (currentPage === 'home') {
                updateChart();
            } else if (currentPage === 'table') {
                populateTable(allData);
                updateTablePageCharts();
            } else if (currentPage === 'selectivity') {
                populateDayFilterForSelectivity(allData);
                updateSelectivityDisplay();
            }

            // Restore button
            if (fetchBtn) {
                fetchBtn.disabled = false;
                fetchBtn.innerHTML = originalText;
            }

        } catch (err) {
            console.error(err);
            alert('Veri çekme sırasında hata oluştu!');
            const fetchBtn = document.getElementById('global-fetch-btn');
            if (fetchBtn) {
                fetchBtn.disabled = false;
                fetchBtn.innerHTML = '<i class="bi bi-download"></i> Veri Getir';
            }
        }
    }

    function getCachedData(startDate, endDate) {
        const cacheKey = `data_cache_${startDate}_${endDate}`;
        const cached = localStorage.getItem(cacheKey);
        if (cached) {
            try {
                return JSON.parse(cached);
            } catch (e) {
                console.error('Cache parse hatası:', e);
                return null;
            }
        }
        return null;
    }

    function saveDataToCache(startDate, endDate, data, sequenceData) {
        const cacheKey = `data_cache_${startDate}_${endDate}`;

        const cacheData = {
            startDate: startDate,
            endDate: endDate,
            savedAt: new Date().toISOString(),
            data: data,
            sequenceData: sequenceData
        };

        try {
            // Clean old cache entries if storage is getting full
            cleanOldCacheEntries();

            const cacheString = JSON.stringify(cacheData);

            // Check if data is too large (localStorage limit is ~5-10MB)
            if (cacheString.length > 4 * 1024 * 1024) { // 4MB limit
                console.warn('Cache data too large, skipping cache save');
                // Still add to saved data list but don't cache
                addToSavedDataList(startDate, endDate, data, sequenceData);
                return;
            }

            localStorage.setItem(cacheKey, cacheString);

            // Also add to saved data list for "Verilerim" page
            addToSavedDataList(startDate, endDate, data, sequenceData);
        } catch (e) {
            if (e.name === 'QuotaExceededError') {
                console.warn('localStorage quota exceeded, cleaning old cache');
                // Clean old cache and try again
                cleanOldCacheEntries(true);
                try {
                    const cacheString = JSON.stringify(cacheData);
                    localStorage.setItem(cacheKey, cacheString);
                    addToSavedDataList(startDate, endDate, data, sequenceData);
                } catch (e2) {
                    console.error('Failed to save cache after cleanup:', e2);
                    // Still add to saved data list
                    addToSavedDataList(startDate, endDate, data, sequenceData);
                }
            } else {
                console.error('Error saving cache:', e);
                // Still add to saved data list
                addToSavedDataList(startDate, endDate, data, sequenceData);
            }
        }
    }

    function cleanOldCacheEntries(aggressive = false) {
        try {
            const cacheKeys = [];
            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (key && key.startsWith('data_cache_')) {
                    cacheKeys.push(key);
                }
            }

            if (cacheKeys.length === 0) return;

            // Sort by key (which includes date) to remove oldest first
            cacheKeys.sort();

            // Remove oldest 50% if aggressive, or oldest 25% otherwise
            const removeCount = aggressive ? Math.floor(cacheKeys.length / 2) : Math.floor(cacheKeys.length / 4);

            for (let i = 0; i < removeCount && i < cacheKeys.length; i++) {
                localStorage.removeItem(cacheKeys[i]);
            }
        } catch (e) {
            console.error('Error cleaning cache:', e);
        }
    }

    function loadCachedData(cachedData, startDate, endDate) {
        // Store globally
        globalData = cachedData.data;
        allData = cachedData.data.data || [];

        // Load sequence data if available
        if (cachedData.sequenceData) {
            updateSequenceChart(cachedData.sequenceData);
        } else {
            // If sequence data not cached, fetch it
            fetchSequenceData(startDate, endDate);
        }

        // Update current selectivity in sidebar
        const selectivityValue = document.getElementById('current-selectivity-value');
        const selectivityDiv = document.getElementById('sidebar-selectivity');
        if (selectivityValue && cachedData.data.selectivity !== undefined) {
            selectivityValue.textContent = cachedData.data.selectivity;
            if (selectivityDiv) selectivityDiv.style.display = 'block';
        }

        // Enable save button and update date range display
        updateSaveDataButton(startDate, endDate);

        // Always populate day filter when data is loaded
        populateDayFilter(allData);

        // Update current page
        if (currentPage === 'home') {
            updateChart();
        } else if (currentPage === 'table') {
            populateTable(allData);
            updateTablePageCharts();
        } else if (currentPage === 'selectivity') {
            populateDayFilterForSelectivity(allData);
            updateSelectivityDisplay();
        }

    }

    function updateCacheStatus(fromCache, savedDate) {
        const statusEl = document.getElementById('cache-status');
        if (!statusEl) return;

        if (fromCache && savedDate) {
            statusEl.innerHTML = `<i class="bi bi-check-circle"></i> Cache'den yüklendi (${savedDate.toLocaleString('tr-TR')})`;
            statusEl.className = 'text-success d-block mt-2';
            statusEl.style.display = 'block';
        } else {
            statusEl.innerHTML = '';
            statusEl.style.display = 'none';
        }
    }

    function addToSavedDataList(startDate, endDate, data, sequenceData) {
        let savedData = JSON.parse(localStorage.getItem('savedDataList') || '[]');

        // Check if this date range already exists
        const existingIndex = savedData.findIndex(item =>
            item.startDate === startDate && item.endDate === endDate
        );

        const entry = {
            id: existingIndex >= 0 ? savedData[existingIndex].id : Date.now().toString(),
            name: existingIndex >= 0 ? savedData[existingIndex].name :
                `${new Date(startDate).toLocaleDateString('tr-TR')} - ${new Date(endDate).toLocaleDateString('tr-TR')}`,
            startDate: startDate,
            endDate: endDate,
            savedAt: new Date().toISOString(),
            data: {
                data: data.data,
                selectivity: data.selectivity,
                shift_stats: data.shift_stats
            },
            sequenceData: sequenceData
        };

        if (existingIndex >= 0) {
            savedData[existingIndex] = entry;
        } else {
            savedData.unshift(entry);
        }

        // Limit to 50 entries
        if (savedData.length > 50) {
            savedData = savedData.slice(0, 50);
        }

        localStorage.setItem('savedDataList', JSON.stringify(savedData));
    }

    async function fetchSequenceData(startDate, endDate, forceFetch = false) {
        // Check cache first
        if (!forceFetch) {
            const cachedData = getCachedData(startDate, endDate);
            if (cachedData && cachedData.sequenceData) {
                updateSequenceChart(cachedData.sequenceData);
                return;
            }
        }

        try {
            const response = await fetch('/fetch-sequence-data', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ start_date: startDate, end_date: endDate })
            });

            const text = await response.text();
            let result;
            try {
                result = JSON.parse(text);
            } catch (err) {
                console.error("Sequence data JSON parse hatası:", err);
                return;
            }

            if (!result.data || !Array.isArray(result.data) || result.data.length === 0) {
                console.log('Sequence data bulunamadı');
                return;
            }

            // Update sequence chart
            updateSequenceChart(result.data);

            // Update cache if we have main data
            if (globalData) {
                const cacheKey = `data_cache_${startDate}_${endDate}`;
                const cached = localStorage.getItem(cacheKey);
                if (cached) {
                    try {
                        const cacheData = JSON.parse(cached);
                        cacheData.sequenceData = result.data;
                        localStorage.setItem(cacheKey, JSON.stringify(cacheData));
                    } catch (e) {
                        console.error('Cache update hatası:', e);
                    }
                }
            }

        } catch (err) {
            console.error('Sequence data çekme hatası:', err);
        }
    }

    function updateSequenceChart(data) {
        const canvas = document.getElementById('sequence-chart');
        if (!canvas) return;

        const ctx = canvas.getContext('2d');

        if (sequenceChartInstance) {
            sequenceChartInstance.destroy();
        }
        const filteredData = data.slice(1, -1);
        // Prepare data
        const labels = filteredData.map(item => item.TARIH);
        const t6Data = filteredData.map(item => item.T6);
        const p3Data = filteredData.map(item => item.P3);
        const p9Data = filteredData.map(item => item.P9);


        sequenceChartInstance = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [
                    {
                        label: 'T6',
                        data: t6Data,
                        backgroundColor: '#2563eb',
                        borderColor: '#1d4ed8',
                        borderWidth: 2,
                        barPercentage: 0.7,
                        categoryPercentage: 0.8
                    },
                    {
                        label: 'P3',
                        data: p3Data,
                        backgroundColor: '#10b981',
                        borderColor: '#059669',
                        borderWidth: 2,
                        barPercentage: 0.7,
                        categoryPercentage: 0.8
                    },
                    {
                        label: 'P9',
                        data: p9Data,
                        backgroundColor: '#f59e0b',
                        borderColor: '#d97706',
                        borderWidth: 2,
                        barPercentage: 0.7,
                        categoryPercentage: 0.8
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: { mode: 'index', intersect: false },
                    datalabels: {
                        display: true,
                        color: '#000',
                        font: {
                            size: 14,
                            weight: '400'
                        },
                        formatter: function (value, context) {
                            // Üstte dataset label, altında değer
                            return value;
                        },
                        anchor: 'end',
                        align: 'top',
                        offset: 4
                    }
                },
                scales: {
                    x: {
                        title: {
                            display: true,
                            color: '#000',
                            font: { size: 18, weight: '700' },
                            padding: { top: 15, bottom: 10 }
                        },
                        ticks: {
                            font: { size: 13, weight: '600' },
                            color: '#374151',
                            maxRotation: 0,
                            minRotation: 0
                        },
                        grid: {
                            color: 'rgba(0,0,0,0.05)',
                            drawBorder: false
                        }
                    },
                    y: {
                        title: {
                            display: true,
                            text: 'Değer (%)',
                            color: '#000',
                            font: { size: 16, weight: '700' }
                        },
                        ticks: {
                            font: { size: 13, weight: '600' },
                            color: '#374151'
                        },
                        beginAtZero: true,
                        grid: {
                            color: 'rgba(0,0,0,0.05)',
                            drawBorder: false
                        }
                    }
                },
                interaction: { mode: 'index', intersect: false }
            }
        });
    }

    async function fetchData() {
        const startDate = document.getElementById('start-date')?.value;
        const endDate = document.getElementById('end-date')?.value;

        if (!startDate || !endDate) {
            alert('Başlangıç ve bitiş tarihini girin!');
            return;
        }

        try {
            const response = await fetch('/fetch-data', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ start_date: startDate, end_date: endDate })
            });

            const text = await response.text();
            console.log("Ham veri:", text);

            let result;
            try {
                result = JSON.parse(text);
            } catch (err) {
                console.error("JSON parse hatası:", err);
                alert('JSON parse hatası!');
                return;
            }

            if (!result.data || !Array.isArray(result.data) || result.data.length === 0) {
                alert('Veri bulunamadı!');
                return;
            }

            allData = result.data;

            // Populate table
            populateTable(allData);

            // Populate day filter
            populateDayFilter(allData);

            // Create chart
            updateChart();

        } catch (err) {
            console.error(err);
            alert('Veri çekme sırasında hata oluştu!');
        }
    }

    // Store original table data for filtering
    let originalTableData = [];

    function populateTable(data) {
        const tableHead = document.querySelector('#rfid-table thead tr');
        const tableBody = document.querySelector('#rfid-table tbody');

        if (!tableHead || !tableBody || data.length === 0) return;

        // Store original data for filtering
        originalTableData = data;
        const first_originalTableData = new Date(originalTableData[0].READ_DATETIME).getMonth() + 1;
        const f_originalTableData = originalTableData.filter((item, idx) => {
            const getItemDate = new Date(item.READ_DATETIME).getMonth() + 1;

            return getItemDate !== first_originalTableData;
        })
        // Table header
        const headers = Object.keys(data[0]);
        tableHead.innerHTML = headers.map(k => `<th>${k}</th>`).join('');

        // Table body
        tableBody.innerHTML = '';
        f_originalTableData.forEach((row, index) => {
            const rowId = `details-${index}`;
            
            // Create main row
            const tr = document.createElement('tr');
            tr.className = 'table-row';
            tr.style.cursor = 'pointer';
            tr.setAttribute('data-bs-toggle', 'collapse');
            tr.setAttribute('data-bs-target', `#${rowId}`);
            tr.setAttribute('data-index', index);
            
            // Create searchable text from all cell values
            const searchableText = headers.map(key => {
                const val = row[key];
                return val !== null && val !== undefined ? String(val).toLowerCase() : '';
            }).join(' ');
            tr.setAttribute('data-search', searchableText);

            tr.innerHTML = headers.map(key => {
                const val = row[key];
                return `<td>${val !== null && val !== undefined ? val : ''}</td>`;
            }).join('');
            tableBody.appendChild(tr);
            
            // Create detail row
            const detailTr = document.createElement('tr');
            detailTr.className = 'collapse';
            detailTr.id = rowId;
            
            // Build detail content
            let detailContent = '<td colspan="' + headers.length + '" class="p-3" style="background: #f8f9fa;">';
            detailContent += '<strong>Detay Bilgileri</strong><br>';
            
            // Add all available fields
            Object.keys(row).forEach(key => {
                if (row[key] !== null && row[key] !== undefined) {
                    detailContent += `📌 <b>${key}:</b> ${row[key]}<br>`;
                }
            });
            
            detailContent += '</td>';
            detailTr.innerHTML = detailContent;
            tableBody.appendChild(detailTr);
        });

        // Update result count
        updateTableResultCount(data.length);
    }

    function filterTable(searchTerm) {
        const tableBody = document.querySelector('#rfid-table tbody');
        if (!tableBody) return;

        const rows = tableBody.querySelectorAll('tr');
        const term = searchTerm.toLowerCase().trim();
        let visibleCount = 0;

        rows.forEach(row => {
            const searchText = row.getAttribute('data-search') || '';
            if (term === '' || searchText.includes(term)) {
                row.style.display = '';
                visibleCount++;
            } else {
                row.style.display = 'none';
            }
        });

        updateTableResultCount(visibleCount);
    }

    function updateTableResultCount(count) {
        const countEl = document.getElementById('table-result-count');
        if (countEl) {
            countEl.textContent = count;
        }
    }

    function populateDayFilter(data) {
        const dayFilter = document.getElementById('day-filter');
        if (!dayFilter) return;

        // Get date range from sidebar inputs
        const startDateInput = document.getElementById('global-start-date');
        const endDateInput = document.getElementById('global-end-date');

        if (!startDateInput || !endDateInput || !startDateInput.value || !endDateInput.value) {
            dayFilter.innerHTML = '<option value="all">Tüm Günler</option>';
            return;
        }

        const startDate = new Date(startDateInput.value);
        const endDate = new Date(endDateInput.value);

        if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
            dayFilter.innerHTML = '<option value="all">Tüm Günler</option>';
            return;
        }

        // Generate day options from date range
        const days = [];
        const currentDate = new Date(startDate);
        currentDate.setDate(currentDate.getDate() + 1)

        while (currentDate < endDate) {
            const dayStr = currentDate.toISOString().split('T')[0]; // YYYY-MM-DD format
            const dayLabel = `${currentDate.getDate()}.${String(currentDate.getMonth() + 1).padStart(2, '0')}.${currentDate.getFullYear()}`;
            days.push({ value: dayStr, label: dayLabel, date: new Date(currentDate) });
            currentDate.setDate(currentDate.getDate() + 1);
        }

        dayFilter.innerHTML = '<option value="all">Tüm Günler</option>' +
            days.map(day => `<option value="${day.value}">${day.label}</option>`).join('');
    }

    function updateChart() {
        if (!allData || allData.length === 0) return;

        const timeIntervalFilter = document.getElementById('time-interval-filter')?.value || 'all';
        const dayFilter = document.getElementById('day-filter')?.value || 'all';
        const intervalMinutes = timeIntervalFilter !== 'all' ? parseInt(timeIntervalFilter, 10) : null;

        // Filter data by selected day (00:00:00 to 23:59:59 of that day)
        let baseData = allData.filter(row => {
            if (dayFilter === 'all') {
                return true;
            }

            // dayFilter is in YYYY-MM-DD format from date input
            // Convert it to DD.MM.YYYY for comparison
            const filterDateParts = dayFilter.split('-');
            if (filterDateParts.length !== 3) return false;

            const filterDateStr = `${filterDateParts[2]}.${filterDateParts[1]}.${filterDateParts[0]}`;

            // Get date part from READ_DATETIME (which is in DD.MM.YYYY HH:MM:SS format)
            const rowDateStr = getDatePart(row.READ_DATETIME);

            return rowDateStr === filterDateStr;
        });

        // Sort base data for consistent grouping
        baseData.sort((a, b) => {
            const dateA = parseDateTime(a.READ_DATETIME);
            const dateB = parseDateTime(b.READ_DATETIME);
            if (!dateA || !dateB) return 0;
            return dateA - dateB;
        });

        // Apply time interval filter (grouping) if needed
        let processedData = baseData;
        if (intervalMinutes) {
            processedData = groupByTimeInterval(baseData, intervalMinutes);
        }

        // Update all 4 charts
        updateAllShiftsChart(processedData, intervalMinutes);
        updateHomeShiftCharts(processedData, intervalMinutes);
    }

    function updateAllShiftsChart(data, intervalMinutes) {
        const shifts = ['1. Vardiya', '2. Vardiya', '3. Vardiya'];
        const colors = {
            '1. Vardiya': '#1d4ed8',
            '2. Vardiya': '#10b981',
            '3. Vardiya': '#f97316'
        };

        const datasets = [];
        let allLabels = new Set();
        const shiftDataMap = {};
        const shiftStartTimes = {
            "1. Vardiya": "00:00:00",
            "2. Vardiya": "08:00:00",
            "3. Vardiya": "16:00:00"
        };
        const maxValue = Math.max(...data.map(row => parseFloat(row.SELECTIVITY)));
        const minValue = Math.min(...data.map(row => parseFloat(row.SELECTIVITY)));

        // Prepare data for each shift
        // data is either raw data (when intervalMinutes is null) or grouped/averaged data (when intervalMinutes is set)
        shifts.forEach(shiftName => {
            const shiftData = data.filter(row => row.SHIFT === shiftName);
            // Sort by time to ensure correct order
            shiftData.sort((a, b) => {
                const dateA = parseDateTime(a.READ_DATETIME);
                const dateB = parseDateTime(b.READ_DATETIME);
                if (!dateA || !dateB) return 0;
                return dateA - dateB;
            });
            const labels = shiftData.map(row => formatDateTime(row.READ_DATETIME));
            // Use SELECTIVITY value directly (already averaged if grouped, raw if not)
            const values = shiftData.map(row => {
                const val = parseFloat(row.SELECTIVITY);
                return isNaN(val) ? null : val;
            });

            if (shiftData.length > 0) {
                const firstItem = shiftData[0];

                const dateStr = firstItem.READ_DATETIME.split(" ")[0];

                // Vardiya başlangıç saatini al
                const startTime = shiftStartTimes[shiftName];

                // Yeni zaman label'i
                const newLabel = `${dateStr} ${startTime}`;

                // İlk değer → shift’in ilk SELECTIVITY değeri
                const firstValue = values[0];

                labels.unshift(newLabel);
                values.unshift(firstValue);
            }

            labels.forEach(l => allLabels.add(l));
            shiftDataMap[shiftName] = { labels, values };
        });

        // Create unified labels (sorted)
        const sortedLabels = Array.from(allLabels).sort((a, b) => {
            const dateA = parseDateTime(a);
            const dateB = parseDateTime(b);
            if (!dateA || !dateB) return 0;
            return dateA - dateB;
        });

        // Create datasets for each shift
        shifts.forEach(shiftName => {
            const { labels, values } = shiftDataMap[shiftName];
            const dataForLabels = sortedLabels.map(label => {
                const index = labels.indexOf(label);
                return index >= 0 ? values[index] : null;
            });

            datasets.push({
                label: shiftName,
                data: dataForLabels,
                borderColor: colors[shiftName],
                backgroundColor: colors[shiftName] + '40',
                borderWidth: 2,
                tension: 0.3,
                fill: false,
                pointRadius: dataForLabels.length > 200 ? 0 : 2,
                pointHoverRadius: 4
            });
        });

        // Calculate overall average
        const allValues = [];
        datasets.forEach(ds => {
            ds.data.forEach(v => {
                if (v !== null && !isNaN(v)) allValues.push(v);
            });
        });
        const overallAvg = allValues.length > 0
            ? (allValues.reduce((sum, v) => sum + v, 0) / allValues.length).toFixed(2)
            : '0.00';

        const avgLabel = document.getElementById('all-shifts-avg-label');
        if (avgLabel) {
            avgLabel.textContent = `Ortalama: ${overallAvg}`;
            const num = parseFloat(overallAvg);
            avgLabel.style.color = "";
            if (num < 15) {
                avgLabel.style.color = '#BF092F'; // kırmızı
            } else if (num < 23) {
                avgLabel.style.color = '#F4F754'; // sarı
            } else {
                avgLabel.style.color = '#658C58'; // yeşil
            }
        }

        const shouldShowLabels = intervalMinutes !== null && sortedLabels.length < 70;

        const canvas = document.getElementById('selectivity-chart');
        if (!canvas) return;

        const ctx = canvas.getContext('2d');

        if (chartInstance) {
            chartInstance.destroy();
        }

        chartInstance = new Chart(ctx, {
            type: 'line',
            data: {
                labels: sortedLabels,
                datasets: datasets.map(ds => ({
                    ...ds,
                    borderWidth: 2.5,
                    tension: 0.4,
                    pointRadius: sortedLabels.length > 300 ? 0 : (sortedLabels.length > 150 ? 1.5 : 3),
                    pointHoverRadius: 6,
                    pointHoverBorderWidth: 2,
                    pointBackgroundColor: ds.borderColor,
                    pointBorderColor: '#ffffff',
                    pointBorderWidth: 1.5
                }))
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: {
                    mode: 'nearest',
                    axis: 'x',
                    intersect: false
                },
                plugins: {
                    legend: {
                        display: true,
                        position: 'top',
                        labels: {
                            usePointStyle: true,
                            padding: 15,
                            font: {
                                size: 13,
                                weight: '500',
                                family: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
                            },
                            boxWidth: 12,
                            boxHeight: 12
                        }
                    },
                    tooltip: {
                        mode: 'index',
                        intersect: false,
                        backgroundColor: 'rgba(0, 0, 0, 0.8)',
                        padding: 12,
                        titleFont: {
                            size: 13,
                            weight: '600'
                        },
                        bodyFont: {
                            size: 12
                        },
                        borderColor: 'rgba(255, 255, 255, 0.1)',
                        borderWidth: 1,
                        cornerRadius: 8,
                        displayColors: true,
                        callbacks: {
                            label: function (context) {
                                const value = context.parsed.y;
                                if (value === null || value === undefined || Number.isNaN(value)) {
                                    return context.dataset.label + ': Veri yok';
                                }
                                return context.dataset.label + ': ' + Number(value).toFixed(0);
                            }
                        }
                    },
                    datalabels: {
                        display: shouldShowLabels,
                        align: 'top',
                        anchor: 'end',
                        backgroundColor: 'transparent',
                        borderColor: 'transparent',
                        color: function (context) {
                            return context.dataset.borderColor;
                        },
                        font: {
                            size: 16,
                            weight: '600',
                            family: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
                        },
                        formatter: function (value) {
                            if (value === null || value === undefined || Number.isNaN(value)) {
                                return '';
                            }
                            return Number(value).toFixed(0);
                        },
                        clamp: true,
                        clip: false
                    }
                },
                scales: {
                    x: {
                        title: {
                            display: true,
                            text: '',
                            font: {
                                size: 13,
                                weight: '600'
                            },
                            padding: { top: 10, bottom: 5 }
                        },
                        ticks: {
                            maxRotation: 45,
                            minRotation: 45,
                            autoSkip: true,
                            font: {
                                size: 16
                            },
                            color: '#000',
                            callback: function (value, index, ticks) {
                                // Label stringini al
                                const label = this.getLabelForValue(value);
                                // "10.11.2025 00:02:03" → sadece saat kısmını döndür
                                return label.split(" ")[1] || label;
                            }
                        },
                        grid: {
                            color: 'rgba(0, 0, 0, 0.05)',
                            drawBorder: false
                        }
                    },
                    y: {
                        title: {
                            display: true,
                            text: 'Adet',
                            color: '#000',
                            font: { size: 16, weight: '700' }
                        },
                        beginAtZero: false,
                        max: maxValue + 15,
                        min: 0,
                        ticks: {
                            font: {
                                size: 16
                            },
                            color: '#000',
                            callback: function (value) {
                                return value.toFixed(0);
                            }
                        },
                        grid: {
                            color: 'rgba(0, 0, 0, 0.05)',
                            drawBorder: false
                        }
                    }
                }
            }
        });
    }

    function generateTimeSlots(startTime, endTime, intervalMinutes) {
        const result = [];

        let current = new Date(`1970-01-01T${startTime}`);
        const end = new Date(`1970-01-01T${endTime}`);

        while (current < end) { // "<=" yerine "<" kullanıyoruz çünkü 24:00:00 geçersiz bir saat
            const hh = String(current.getHours()).padStart(2, "0");
            const mm = String(current.getMinutes()).padStart(2, "0");
            const ss = String(current.getSeconds()).padStart(2, "0");

            result.push(`${hh}:${mm}:${ss}`);

            current = new Date(current.getTime() + intervalMinutes * 60000);
        }

        return result;
    }

    function findClosestValue(timeSlots, shiftData) {
        return timeSlots.map(slot => {
            const slotDate = parseDateTime(`01.01.2000 ${slot}`);

            // Filtre: slot'tan küçük olanlar
            const validRows = shiftData.filter(row => {
                const rowTime = parseDateTime(`01.01.2000 ${row.READ_DATETIME.split(" ")[1]}`);
                return rowTime <= slotDate;
            });

            if (validRows.length === 0) return null;

            // En yakını bul
            const lastRow = validRows[validRows.length - 1];
            return parseFloat(lastRow.SELECTIVITY) || null;
        });
    }

    function parseDateTime(datetimeStr) {
        // Türkçe tarih formatını parse etmek için
        if (datetimeStr.includes('.')) {
            return parseTurkishDate(datetimeStr);
        }

        // ISO formatı için
        return new Date(datetimeStr);
    }

    function parseTurkishDate(datetimeStr) {
        const [datePart, timePart] = datetimeStr.split(" ");
        const [day, month, year] = datePart.split(".").map(Number);
        const [hour, min, sec] = timePart.split(":").map(Number);

        return new Date(year, month - 1, day, hour, min, sec);
    }

    function formatDateTime(datetimeStr) {
        const date = parseDateTime(datetimeStr);
        const hh = String(date.getHours()).padStart(2, "0");
        const mm = String(date.getMinutes()).padStart(2, "0");
        const ss = String(date.getSeconds()).padStart(2, "0");
        return `${hh}:${mm}:${ss}`;
    }

    function updateHomeShiftCharts(baseData, intervalMinutes) {
        console.log('homeShiftCharts:', baseData);

        const shifts = ['1. Vardiya', '2. Vardiya', '3. Vardiya'];
        const shiftStartTimes = {
            "1. Vardiya": "00:00:00",
            "2. Vardiya": "08:00:00",
            "3. Vardiya": "16:00:00"
        };
        const shiftEndTimes = {
            "1. Vardiya": "08:00:00",
            "2. Vardiya": "16:00:00",
            "3. Vardiya": "23:59:59"  // 24:00:00 yerine 23:59:59 kullanıyoruz
        };

        shifts.forEach((shiftName, index) => {
            let shiftData = baseData.filter(row =>
                row.SHIFT === shiftName
            );

            // --- SORT ---
            shiftData.sort((a, b) => parseDateTime(a.READ_DATETIME) - parseDateTime(b.READ_DATETIME));

            let labels = [];
            let values = [];

            // Eğer interval seçildiyse → slot üret
            if (intervalMinutes && intervalMinutes !== "all") {
                const start = shiftStartTimes[shiftName];
                const end = shiftEndTimes[shiftName];
                labels = generateTimeSlots(start, end, parseInt(intervalMinutes));
                values = findClosestValue(labels, shiftData);
            } else {
                // Ham veri - tarih bilgisini kaldırıp sadece saati göster
                labels = shiftData.map(row => {
                    const datetime = parseDateTime(row.READ_DATETIME);
                    const hh = String(datetime.getHours()).padStart(2, "0");
                    const mm = String(datetime.getMinutes()).padStart(2, "0");
                    const ss = String(datetime.getSeconds()).padStart(2, "0");
                    return `${hh}:${mm}:${ss}`;
                });
                values = shiftData.map(row => parseFloat(row.SELECTIVITY) || null);
            }

            // Grafik başlangıcını vardiya başlangıç saatine ayarla
            if (shiftData.length > 0) {
                const firstItem = shiftData[0];
                const dateStr = firstItem.READ_DATETIME.split(" ")[0];
                const startTime = shiftStartTimes[shiftName];

                // İlk değer → shift'in ilk SELECTIVITY değeri
                const firstValue = values[0] !== undefined ? values[0] : null;

                // Eğer ilk veri noktası vardiya başlangıcından sonraysa, başlangıca boş bir nokta ekle
                const firstDataTime = formatDateTime(firstItem.READ_DATETIME);
                if (firstDataTime !== startTime) {
                    labels.unshift(startTime);
                    values.unshift(firstValue);
                }
            }

            // Calculate average for this shift
            const validValues = values.filter(val => val !== null && !isNaN(val));
            const avgValue = validValues.length > 0
                ? (validValues.reduce((sum, val) => sum + val, 0) / validValues.length).toFixed(2)
                : '0.00';

            // Update average label
            const avgLabel = document.getElementById(`shift-${index + 1}-avg-label`);
            if (avgLabel) {
                avgLabel.textContent = `Ortalama: ${avgValue}`;
                const num = parseFloat(avgValue);
                avgLabel.style.color = "";
                if (num < 15) {
                    avgLabel.style.color = '#BF092F'; // kırmızı
                } else if (num < 23) {
                    avgLabel.style.color = '#F4F754'; // sarı
                } else {
                    avgLabel.style.color = '#658C58'; // yeşil
                }
            }

            const canvasId = `selectivity-chart-shift-${index + 1}`;
            const shouldShowLabels = intervalMinutes !== null && labels.length < 70;
            renderHomeShiftChart(shiftName, canvasId, labels, values, HOME_SHIFT_COLORS[shiftName], shouldShowLabels);
        });
    }

    function renderHomeShiftChart(shiftName, canvasId, labels, data, color, shouldShowLabels = false) {
        const canvas = document.getElementById(canvasId);
        const maxValue = Math.max(...data);
        const minValue = Math.min(...data);

        if (!canvas) return;

        const ctx = canvas.getContext('2d');
        if (homeShiftCharts[shiftName]) {
            homeShiftCharts[shiftName].destroy();
        }

        homeShiftCharts[shiftName] = new Chart(ctx, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [{
                    label: `${shiftName} Selectivity`,
                    data: data,
                    borderColor: color,
                    backgroundColor: color + '20',
                    borderWidth: 2.5,
                    tension: 0.4,
                    fill: {
                        target: 'origin',
                        above: color + '15'
                    },
                    pointRadius: data.length > 300 ? 0 : (data.length > 150 ? 1.5 : 3),
                    pointHoverRadius: 6,
                    pointHoverBorderWidth: 2,
                    pointBackgroundColor: color,
                    pointBorderColor: '#ffffff',
                    pointBorderWidth: 1.5
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: {
                    mode: 'nearest',
                    axis: 'x',
                    intersect: false
                },
                plugins: {
                    legend: {
                        display: false
                    },
                    tooltip: {
                        mode: 'index',
                        intersect: false,
                        backgroundColor: 'rgba(0, 0, 0, 0.8)',
                        padding: 12,
                        titleFont: {
                            size: 13,
                            weight: '600'
                        },
                        bodyFont: {
                            size: 12
                        },
                        borderColor: 'rgba(255, 255, 255, 0.1)',
                        borderWidth: 1,
                        cornerRadius: 8,
                        displayColors: true,
                        callbacks: {
                            label: function (context) {
                                const value = context.parsed.y;
                                if (value === null || value === undefined || Number.isNaN(value)) {
                                    return 'Veri yok';
                                }
                                return 'Araç Adedi: ' + Number(value).toFixed(0);
                            }
                        }
                    },
                    datalabels: {
                        display: shouldShowLabels,
                        align: 'top',
                        anchor: 'end',
                        backgroundColor: 'transparent',
                        borderColor: 'transparent',
                        color: color,
                        font: {
                            size: 16,
                            weight: '600',
                            family: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
                        },
                        formatter: function (value) {
                            if (value === null || value === undefined || Number.isNaN(value)) {
                                return '';
                            }
                            return Number(value).toFixed(0);
                        },
                        clamp: true,
                        clip: false
                    }
                },
                scales: {
                    x: {
                        title: {
                            display: true,
                            text: '',
                            font: {
                                size: 12,
                                weight: '600'
                            },
                            padding: { top: 10, bottom: 5 }
                        },
                        ticks: {
                            maxRotation: 45,
                            minRotation: 45,
                            autoSkip: true,
                            font: {
                                size: 16
                            },
                            color: '#000',
                            callback: function (value, index, ticks) {
                                // Label stringini al
                                const label = this.getLabelForValue(value);
                                // "10.11.2025 00:02:03" → sadece saat kısmını döndür
                                return label.split(" ")[1] || label;
                            }
                        },
                        grid: {
                            color: 'rgba(0, 0, 0, 0.05)',
                            drawBorder: false
                        }
                    },
                    y: {
                        title: {
                            display: true,
                            text: 'Adet',
                            color: '#000',
                            font: { size: 16, weight: '700' }
                        },
                        beginAtZero: false,
                        max: maxValue + 15,
                        min: 0,
                        ticks: {
                            font: {
                                size: 16
                            },
                            color: '#000',
                            callback: function (value) {
                                return value.toFixed(0);
                            }
                        },
                        grid: {
                            color: 'rgba(0, 0, 0, 0.05)',
                            drawBorder: false
                        }
                    }
                }
            }
        });
    }

    function groupByTimeInterval(data, intervalMinutes) {
        if (!data || data.length === 0) return data;

        const grouped = [];
        let currentGroup = null;
        let currentGroupTime = null;

        data.forEach(row => {
            const date = parseDateTime(row.READ_DATETIME);
            if (!date) return;

            // Ensure READ_DATETIME is in DD.MM.YYYY HH:MM:SS format
            const formattedDateTime = formatDateTime(row.READ_DATETIME);

            if (!currentGroupTime) {
                currentGroupTime = new Date(date);
                currentGroup = {
                    READ_DATETIME: formattedDateTime,
                    SELECTIVITY: parseFloat(row.SELECTIVITY) || 0,
                    SHIFT: row.SHIFT,
                    count: 1
                };
            } else {
                const diffMinutes = (date - currentGroupTime) / (1000 * 60);

                if (diffMinutes < intervalMinutes) {
                    // Update to the last selectivity value in the group
                    currentGroup.SELECTIVITY = parseFloat(row.SELECTIVITY) || 0;
                    currentGroup.count++;
                } else {
                    // Start new group
                    grouped.push(currentGroup);
                    currentGroupTime = new Date(date);
                    currentGroup = {
                        READ_DATETIME: formattedDateTime,
                        SELECTIVITY: parseFloat(row.SELECTIVITY) || 0,
                        SHIFT: row.SHIFT,
                        count: 1
                    };
                }
            }
        });

        if (currentGroup) {
            grouped.push(currentGroup);
        }

        return grouped;
    }

    function formatDateTime(dateTimeStr) {
        if (!dateTimeStr) return '';

        const str = String(dateTimeStr).trim();

        // If already in DD.MM.YYYY HH:MM:SS format, return as is
        if (/^\d{2}\.\d{2}\.\d{4}\s+\d{2}:\d{2}:\d{2}$/.test(str)) {
            return str;
        }

        // Parse and format to DD.MM.YYYY HH:MM:SS
        const date = parseDateTime(dateTimeStr);
        if (date) {
            const pad = (value) => value.toString().padStart(2, '0');
            return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
        }

        // Fallback: return original string
        return str;
    }

    // Helper function to extract date part in DD.MM.YYYY format
    function getDatePart(dateTimeStr) {
        const date = parseDateTime(dateTimeStr);
        if (date) {
            const pad = (value) => value.toString().padStart(2, '0');
            return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`;
        }
        return null;
    }

    // Table Page Functions
    function initializeTablePage() {
        currentPage = 'table';

        // Setup search functionality
        const searchInput = document.getElementById('table-search-input');
        const searchClear = document.getElementById('table-search-clear');

        if (searchInput) {
            searchInput.addEventListener('input', (e) => {
                const term = e.target.value;
                filterTable(term);

                // Show/hide clear button
                if (searchClear) {
                    if (term.length > 0) {
                        searchClear.style.display = 'block';
                    } else {
                        searchClear.style.display = 'none';
                    }
                }
            });
        }

        if (searchClear) {
            searchClear.addEventListener('click', () => {
                if (searchInput) {
                    searchInput.value = '';
                    searchClear.style.display = 'none';
                    filterTable('');
                }
            });
        }

        // If we have global data, update the page
        if (globalData && globalData.data) {
            populateTable(globalData.data);
            updateTablePageCharts();
        }
    }

    // Global variables to store chart instances for table page
    let tableShiftChartInstance = null;
    let tableHourlyChartInstance = null;

    function updateTablePageCharts() {
        if (!globalData || !globalData.data || globalData.data.length === 0) return;

        const data = globalData.data;

        // Shift-based record count chart
        const shiftChartCanvas = document.getElementById('table-shift-chart');
        if (shiftChartCanvas) {
            const ctx = shiftChartCanvas.getContext('2d');
            const shiftCounts = { '1. Vardiya': 0, '2. Vardiya': 0, '3. Vardiya': 0 };
            data.forEach(row => {
                if (row.SHIFT && shiftCounts.hasOwnProperty(row.SHIFT)) {
                    shiftCounts[row.SHIFT]++;
                }
            });

            // Destroy existing chart instance if it exists
            if (tableShiftChartInstance) {
                tableShiftChartInstance.destroy();
            }

            tableShiftChartInstance = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: Object.keys(shiftCounts),
                    datasets: [{
                        label: 'Kayıt Sayısı',
                        data: Object.values(shiftCounts),
                        backgroundColor: '#2563eb',
                        borderColor: '#1d4ed8',
                        borderWidth: 1
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: true,
                    scales: {
                        y: { beginAtZero: true }
                    }
                }
            });
        }

        // Hourly distribution chart
        const hourlyChartCanvas = document.getElementById('table-hourly-chart');
        if (hourlyChartCanvas) {
            const ctx = hourlyChartCanvas.getContext('2d');
            const hourlyCounts = Array(24).fill(0);
            data.forEach(row => {
                if (row.READ_DATETIME) {
                    const date = parseDateTime(row.READ_DATETIME);
                    if (date) {
                        const hour = date.getHours();
                        hourlyCounts[hour]++;
                    }
                }
            });

            // Destroy existing chart instance if it exists
            if (tableHourlyChartInstance) {
                tableHourlyChartInstance.destroy();
            }

            tableHourlyChartInstance = new Chart(ctx, {
                type: 'line',
                data: {
                    labels: Array.from({ length: 24 }, (_, i) => i + ':00'),
                    datasets: [{
                        label: 'Kayıt Sayısı',
                        data: hourlyCounts,
                        borderColor: '#2563eb',
                        backgroundColor: 'rgba(37, 99, 235, 0.1)',
                        tension: 0.3,
                        fill: true
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: true,
                    scales: {
                        y: { beginAtZero: true }
                    }
                }
            });
        }
    }

    // Selectivity Page Functions
    let selectivityData = null;
    let selectivityShiftCharts = {
        '1. Vardiya': null,
        '2. Vardiya': null,
        '3. Vardiya': null
    };
    let bg02Chart = null;

    function initializeSelectivityPage() {
        currentPage = 'selectivity';
        const shiftFilter = document.getElementById('selectivity-shift-filter');
        const dayFilter = document.getElementById('selectivity-day-filter');

        if (shiftFilter) {
            shiftFilter.addEventListener('change', updateSelectivityDisplay);
        }

        if (dayFilter) {
            dayFilter.addEventListener('change', updateSelectivityDisplay);
        }

        // If we have global data, update the page
        if (globalData) {
            selectivityData = globalData;
            populateDayFilterForSelectivity(globalData.data || []);
            updateSelectivityDisplay();
        }
    }

    function getDefaultShiftStat() {
        return {
            max_selectivity: 0,
            min_selectivity: 0,
            avg_selectivity: 0,
            entries: 0,
            exits: 0,
            unique_vehicles: 0,
            total_records: 0,
            selectivity_over_time: [],
            times_over_time: [],
            ters: 0,
            monotone: 0,
            duz: 0,
            plus: 0
        };
    }

    function getDefaultShiftStatsObject() {
        return {
            '1. Vardiya': getDefaultShiftStat(),
            '2. Vardiya': getDefaultShiftStat(),
            '3. Vardiya': getDefaultShiftStat()
        };
    }

    function formatDateForDisplay(dateStr) {
        if (!dateStr) return '';
        const safeDate = dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`;
        const date = new Date(safeDate);
        if (Number.isNaN(date.getTime())) {
            return dateStr;
        }
        return date.toLocaleDateString('tr-TR');
    }

    function populateDayFilterForSelectivity(data) {
        const dayFilter = document.getElementById('selectivity-day-filter');
        if (!dayFilter) return;

        const dailyStats = (selectivityData && selectivityData.daily_shift_stats) || (globalData && globalData.daily_shift_stats);
        if (dailyStats && Object.keys(dailyStats).length > 0) {
            const trimedDailyStates = Object.keys(dailyStats).slice(1, -1);
            const sortedDays = trimedDailyStates.sort((a, b) => new Date(a) - new Date(b));
            dayFilter.innerHTML = '<option value="all">Tüm Günler</option>' +
                sortedDays.map(day => `<option value="${day}">${formatDateForDisplay(day)}</option>`).join('');
            return;
        }

        if (!data || data.length === 0) {
            dayFilter.innerHTML = '<option value="all">Tüm Günler</option>';
            return;
        }

        const days = new Set();
        data.forEach(row => {
            if (row.READ_DATETIME) {
                const date = parseDateTime(row.READ_DATETIME);
                if (date) {
                    const isoDay = date.toISOString().split('T')[0];
                    days.add(isoDay);
                }
            }
        });

        const sortedDays = Array.from(days).sort((a, b) => new Date(a) - new Date(b));
        dayFilter.innerHTML = '<option value="all">Tüm Günler</option>' +
            sortedDays.map(day => `<option value="${day}">${formatDateForDisplay(day)}</option>`).join('');
    }

    function updateSelectivityDisplay() {
        if (!selectivityData || !selectivityData.shift_stats) {
            if (globalData && globalData.shift_stats) {
                selectivityData = globalData;
            } else {
                return;
            }
        }

        const shiftFilter = document.getElementById('selectivity-shift-filter')?.value || 'all';
        const dayFilter = document.getElementById('selectivity-day-filter')?.value || 'all';

        const dailyStats = selectivityData.daily_shift_stats || {};
        let statsSource = selectivityData.shift_stats || getDefaultShiftStatsObject();

        if (dayFilter !== 'all' && dailyStats[dayFilter]) {
            statsSource = dailyStats[dayFilter];
        }

        if (!statsSource || Object.keys(statsSource).length === 0) {
            statsSource = getDefaultShiftStatsObject();
        }

        let statsToShow = {};

        if (shiftFilter === 'all') {
            statsToShow = Object.assign(getDefaultShiftStatsObject(), statsSource);
        } else {
            statsToShow[shiftFilter] = Object.assign(
                getDefaultShiftStat(),
                statsSource[shiftFilter] || {}
            );
        }

        createBentoGrid(statsToShow);
        updateSelectivityCharts(statsToShow);
    }

    function createBentoGrid(stats) {
        const grid = document.getElementById('selectivity-bento-grid');
        if (!grid) return;

        grid.innerHTML = '';

        const shifts = ['1. Vardiya', '2. Vardiya', '3. Vardiya'];

        shifts.forEach((shiftName, index) => {
            const stat = Object.assign(getDefaultShiftStat(), stats[shiftName] || {});

            const card = document.createElement('div');
            card.className = 'bento-card';

            card.innerHTML = `
                <div class="bento-card-header">
                    <div>
                        <div class="bento-card-title">${shiftName}</div>
                        <div class="bento-card-value">${stat.avg_selectivity}</div>
                        <small class="text-muted">Ortalama Selectivity</small>
                    </div>
                    <div class="bento-card-icon">
                        <i class="bi bi-speedometer2"></i>
                    </div>
                </div>
                <div class="row mt-3">
                    <div class="col-6 mb-2">
                        <small class="text-muted d-block">Maksimum</small>
                        <strong>${stat.max_selectivity}</strong>
                    </div>
                    <div class="col-6 mb-2">
                        <small class="text-muted d-block">Minimum</small>
                        <strong>${stat.min_selectivity}</strong>
                    </div>
                    <div class="col-6 mb-2">
                        <small class="text-muted d-block">Girişler</small>
                        <strong>${stat.entries}</strong>
                    </div>
                    <div class="col-6 mb-2">
                        <small class="text-muted d-block">Çıkışlar</small>
                        <strong>${stat.exits}</strong>
                    </div>
                    <div class="col-6 mb-2">
                        <small class="text-muted d-block">Benzersiz Araç</small>
                        <strong>${stat.unique_vehicles}</strong>
                    </div>
                    <div class="col-6 mb-2">
                        <small class="text-muted d-block">Toplam Kayıt</small>
                        <strong>${stat.total_records}</strong>
                    </div>
                </div>
                <div class="mt-3 pt-3 border-top">
                    <small class="text-muted d-block mb-2">Maske Dağılımı</small>
                    <div class="row">
                        <div class="col-3 text-center">
                            <small class="text-muted d-block">Ters</small>
                            <strong>${stat.ters}</strong>
                        </div>
                        <div class="col-3 text-center">
                            <small class="text-muted d-block">Monotone</small>
                            <strong>${stat.monotone}</strong>
                        </div>
                        <div class="col-3 text-center">
                            <small class="text-muted d-block">Düz</small>
                            <strong>${stat.duz}</strong>
                        </div>
                        <div class="col-3 text-center">
                            <small class="text-muted d-block">Plus</small>
                            <strong>${stat.plus}</strong>
                        </div>
                    </div>
                </div>
            `;

            grid.appendChild(card);
        });
    }

    function updateShiftTimeCharts(stats) {
        const shifts = ['1. Vardiya', '2. Vardiya', '3. Vardiya'];
        const colors = {
            '1. Vardiya': '#667eea',
            '2. Vardiya': '#764ba2',
            '3. Vardiya': '#f093fb'
        };

        shifts.forEach((shiftName, index) => {
            const stat = Object.assign(getDefaultShiftStat(), stats[shiftName] || {});
            const canvas = document.getElementById(`selectivity-time-chart-${index + 1}`);
            const avgLabel = document.getElementById(`shift-${index + 1}-avg-label`);
            if (avgLabel) {
                const avgValue = (stat.avg_selectivity !== undefined && stat.avg_selectivity !== null)
                    ? Number(stat.avg_selectivity).toFixed(2)
                    : '0.00';
                avgLabel.textContent = `${shiftName} ortalaması: ${avgValue}%`;
            }

            if (!canvas) return;

            const labels = stat.times_over_time || [];
            const data = stat.selectivity_over_time || [];
            const shouldShowLabels = data.length > 0 && data.length < 70;

            const ctx = canvas.getContext('2d');

            if (selectivityShiftCharts[shiftName]) {
                selectivityShiftCharts[shiftName].destroy();
            }

            selectivityShiftCharts[shiftName] = new Chart(ctx, {
                type: 'line',
                data: {
                    labels: labels,
                    datasets: [{
                        label: `${shiftName} Selectivity`,
                        data: data,
                        borderColor: colors[shiftName],
                        backgroundColor: colors[shiftName] + '20',
                        borderWidth: 2,
                        tension: 0.3,
                        fill: false,
                        pointRadius: data.length > 120 ? 0 : 2,
                        pointHoverRadius: 4
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: {
                            display: false
                        },
                        tooltip: {
                            mode: 'index',
                            intersect: false
                        },
                        datalabels: {
                            display: shouldShowLabels,
                            align: 'top',
                            anchor: 'end',
                            backgroundColor: colors[shiftName],
                            borderColor: '#ffffff',
                            borderRadius: 4,
                            borderWidth: 1,
                            color: '#ffffff',
                            font: {
                                size: 10,
                                weight: '600'
                            },
                            padding: {
                                top: 2,
                                bottom: 2,
                                left: 4,
                                right: 4
                            },
                            formatter: function (value) {
                                return Number(value).toFixed(0);
                            },
                            clip: false
                        }
                    },
                    scales: {
                        x: {
                            title: {
                                display: true,
                                text: 'READ_DATETIME'
                            },
                            ticks: {
                                maxRotation: 45,
                                minRotation: 45,
                                autoSkip: true
                            }
                        },
                        y: {
                            title: {
                                display: true,
                                text: 'Adet'
                            },
                            beginAtZero: false
                        }
                    }
                }
            });
        });
    }

    function updateBg02Chart(stats) {
        const bg02Canvas = document.getElementById('bg02-chart');
        const dailyDate = Object.keys(globalData.daily_shift_stats);
        const trimDailyDate = dailyDate.slice(1, -1);

        if (bg02Canvas) {
            const ctx = bg02Canvas.getContext('2d');

            if (bg02Chart) {
                bg02Chart.destroy();
            }

            // Get filter element or create it if it doesn't exist
            let filterElement = document.getElementById('bg02-chart-filter');
            if (!filterElement) {
                const chartContainer = bg02Canvas.parentElement;
                filterElement = document.createElement('select');
                filterElement.id = 'bg02-chart-filter';
                filterElement.className = 'form-select form-select-sm mb-2';
                filterElement.innerHTML = `
                    <option value="all">Tüm Vardiyalar</option>
                    <option value="1. Vardiya">1. Vardiya</option>
                    <option value="2. Vardiya">2. Vardiya</option>
                    <option value="3. Vardiya">3. Vardiya</option>
                `;
                chartContainer.insertBefore(filterElement, bg02Canvas);
            }

            // Get selected filter value
            const selectedFilter = filterElement.value || 'all';

            // Calculate data based on filter
            let labels = [];
            let tersData = [];
            let duzData = [];
            let plusData = [];
            let monotoneData = [];

            const backgroundColors = {
                'Ters': '#667eea',
                'Monotone': '#764ba2',
                'Düz': '#f093fb',
                'Plus': '#4facfe'
            };

            if (selectedFilter === 'all') {
                // Show data for all shifts combined
                labels = trimDailyDate;

                trimDailyDate.forEach(date => {
                    const dayStats = globalData.daily_shift_stats[date];
                    let totalTers = 0, totalMonotone = 0, totalDuz = 0, totalPlus = 0;

                    Object.values(dayStats).forEach(shift => {
                        totalTers += shift.ters || 0;
                        totalMonotone += shift.monotone || 0;
                        totalDuz += shift.duz || 0;
                        totalPlus += shift.plus || 0;
                    });

                    tersData.push(totalTers);
                    monotoneData.push(totalMonotone);
                    duzData.push(totalDuz);
                    plusData.push(totalPlus);
                });
            } else {
                // For individual shift, show data per day
                labels = trimDailyDate;

                trimDailyDate.forEach(date => {
                    const dayStats = globalData.daily_shift_stats[date];
                    const shiftStats = dayStats[selectedFilter];

                    if (shiftStats) {
                        tersData.push(shiftStats.ters || 0);
                        monotoneData.push(shiftStats.monotone || 0);
                        duzData.push(shiftStats.duz || 0);
                        plusData.push(shiftStats.plus || 0);
                    } else {
                        tersData.push(0);
                        monotoneData.push(0);
                        duzData.push(0);
                        plusData.push(0);
                    }
                });
            }

            bg02Chart = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: labels,
                    datasets: [
                        {
                            label: 'Ters',
                            data: tersData,
                            backgroundColor: backgroundColors['Ters'],
                            borderWidth: 2,
                            borderColor: '#fff'
                        },
                        {
                            label: 'Monotone',
                            data: monotoneData,
                            backgroundColor: backgroundColors['Monotone'],
                            borderWidth: 2,
                            borderColor: '#fff'
                        },
                        {
                            label: 'Düz',
                            data: duzData,
                            backgroundColor: backgroundColors['Düz'],
                            borderWidth: 2,
                            borderColor: '#fff'
                        },
                        {
                            label: 'Plus',
                            data: plusData,
                            backgroundColor: backgroundColors['Plus'],
                            borderWidth: 2,
                            borderColor: '#fff'
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: true,
                    plugins: {
                        legend: {
                            display: false,
                            position: 'top'
                        },
                        datalabels: {
                            color: '#000',
                            font: {
                                weight: '600'
                            },
                            align: 'top',
                            anchor: 'end',
                        }
                    },
                    scales: {
                        y: {
                            beginAtZero: true,
                            title: {
                                display: true,
                                color: '#000',
                                font: { size: 16, weight: '700' }
                            },
                            ticks: {
                                color: '#000'
                            }
                        },
                        x: {
                            title: {
                                display: true,
                                color: '#000',
                                font: { size: 16, weight: '700' }
                            },
                            ticks: {
                                color: '#000'
                            }
                        }
                    }
                }
            });

            // Add event listener for filter change
            filterElement.onchange = function () {
                updateBg02Chart(stats);
            };
        }
    }

    function updateSelectivityCharts(stats) {
        updateShiftTimeCharts(stats);
        updateBg02Chart(stats);
        updateSelectivityAdditionalCharts(stats);
    }

    // Global variables for additional charts in selectivity page
    let shiftComparisonChartInstance = null;
    let entriesExitsChartInstance = null;
    let selectivityRangesChartInstance = null;

    function updateSelectivityAdditionalCharts(stats) {
        // Shift Comparison Chart
        const shiftCompCanvas = document.getElementById('shift-comparison-chart');
        if (shiftCompCanvas) {
            const ctx = shiftCompCanvas.getContext('2d');
            const shifts = ['1. Vardiya', '2. Vardiya', '3. Vardiya'];
            const avgData = shifts.map(s => stats[s]?.avg_selectivity || 0);
            const maxData = shifts.map(s => stats[s]?.max_selectivity || 0);

            // Destroy existing chart instance if it exists
            if (shiftComparisonChartInstance) {
                shiftComparisonChartInstance.destroy();
            }

            shiftComparisonChartInstance = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: shifts,
                    datasets: [{
                        label: 'Ortalama',
                        data: avgData,
                        backgroundColor: '#2563eb'
                    }, {
                        label: 'Maksimum',
                        data: maxData,
                        backgroundColor: '#1d4ed8'
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: true,
                    scales: { y: { beginAtZero: true } },
                    plugins: {
                        datalabels: {
                            color: '#000',
                            font: {
                                weight: '600'
                            },
                            align: 'center',
                            anchor: 'center',
                        }
                    },
                    scales: {
                        y: {
                            beginAtZero: true,
                            title: {
                                display: true,
                                color: '#000',
                                font: { size: 16, weight: '700' }
                            },
                            ticks: {
                                color: '#000'
                            }
                        },
                        x: {
                            title: {
                                display: true,
                                color: '#000',
                                font: { size: 16, weight: '700' }
                            },
                            ticks: {
                                color: '#000'
                            }
                        }
                    }
                }
            });
        }

        // Entries/Exits Chart
        const entriesExitsCanvas = document.getElementById('entries-exits-chart');
        if (entriesExitsCanvas) {
            const ctx = entriesExitsCanvas.getContext('2d');
            const shifts = ['1. Vardiya', '2. Vardiya', '3. Vardiya'];
            const entries = shifts.map(s => stats[s]?.entries || 0);
            const exits = shifts.map(s => stats[s]?.exits || 0);

            // Destroy existing chart instance if it exists
            if (entriesExitsChartInstance) {
                entriesExitsChartInstance.destroy();
            }

            entriesExitsChartInstance = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: shifts,
                    datasets: [{
                        label: 'Girişler',
                        data: entries,
                        backgroundColor: '#10b981'
                    }, {
                        label: 'Çıkışlar',
                        data: exits,
                        backgroundColor: '#ef4444'
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: true,
                    scales: { y: { beginAtZero: true } }
                }
            });
        }

        // Selectivity Ranges Chart
        const rangesCanvas = document.getElementById('selectivity-ranges-chart');
        if (rangesCanvas) {
            const ctx = rangesCanvas.getContext('2d');
            let labels = ["1. Vardiya", "2. Vardiya", "3. Vardiya"];
            console.log(Object.values(stats))
            console.log(Object.values(stats).map(stat => stat.avg_selectivity))

            // Destroy existing chart instance if it exists
            if (selectivityRangesChartInstance) {
                selectivityRangesChartInstance.destroy();
            }

            selectivityRangesChartInstance = new Chart(ctx, {
                type: 'doughnut',
                data: {
                    labels: labels,
                    datasets: [{
                        data: Object.values(stats).map(stat => stat.avg_selectivity),
                        backgroundColor: ['#ef4444', '#f59e0b', '#3b82f6', '#10b981'],
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: true,
                    plugins: {
                        datalabels: {
                            color: '#000',
                            font: {
                                weight: '400',
                                size: 16,
                            }
                        }
                    }
                },
            });
        }
    }

    // My Data Page Functions
    let allSavedData = []; // Store all saved data for filtering

    function initializeMyDataPage() {
        currentPage = 'my-data';

        const saveBtn = document.getElementById('save-current-data-btn');
        const saveNameInput = document.getElementById('save-data-name');
        const clearAllBtn = document.getElementById('clear-all-data-btn');
        const searchInput = document.getElementById('my-data-search-input');
        const searchClear = document.getElementById('my-data-search-clear');

        if (saveBtn) {
            saveBtn.addEventListener('click', saveCurrentData);
        }

        if (saveNameInput) {
            saveNameInput.addEventListener('input', (e) => {
                const saveBtn = document.getElementById('save-current-data-btn');
                if (saveBtn) {
                    saveBtn.disabled = !e.target.value.trim() || !globalData;
                }
            });
        }

        if (clearAllBtn) {
            clearAllBtn.addEventListener('click', clearAllSavedData);
        }

        // Search functionality
        if (searchInput) {
            searchInput.addEventListener('input', (e) => {
                filterSavedDataList(e.target.value);
                if (searchClear) {
                    searchClear.style.display = e.target.value.length > 0 ? 'block' : 'none';
                }
            });
        }

        if (searchClear) {
            searchClear.addEventListener('click', () => {
                if (searchInput) {
                    searchInput.value = '';
                    searchClear.style.display = 'none';
                    filterSavedDataList('');
                }
            });
        }

        // Load and display saved data
        loadSavedDataList();

        // Update save button state
        if (globalData) {
            updateSaveDataButton(
                document.getElementById('global-start-date')?.value,
                document.getElementById('global-end-date')?.value
            );
        }
    }

    function updateSaveDataButton(startDate, endDate) {
        const saveBtn = document.getElementById('save-current-data-btn');
        const dateRangeDisplay = document.getElementById('save-data-date-range');
        const nameInput = document.getElementById('save-data-name');

        if (dateRangeDisplay && startDate && endDate) {
            const start = new Date(startDate).toLocaleDateString('tr-TR');
            const end = new Date(endDate).toLocaleDateString('tr-TR');
            dateRangeDisplay.innerHTML = `<strong>${start}</strong> - <strong>${end}</strong>`;

            // Auto-suggest name if input is empty
            if (nameInput && !nameInput.value.trim()) {
                const startDateObj = new Date(startDate);
                const endDateObj = new Date(endDate);
                const monthNames = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
                    'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

                let suggestedName = '';
                if (startDateObj.getMonth() === endDateObj.getMonth() &&
                    startDateObj.getFullYear() === endDateObj.getFullYear()) {
                    suggestedName = `${monthNames[startDateObj.getMonth()]} ${startDateObj.getFullYear()} Analizi`;
                } else {
                    suggestedName = `${startDateObj.getDate()}.${startDateObj.getMonth() + 1}.${startDateObj.getFullYear()} - ${endDateObj.getDate()}.${endDateObj.getMonth() + 1}.${endDateObj.getFullYear()}`;
                }

                nameInput.placeholder = suggestedName;
            }
        }

        if (saveBtn) {
            saveBtn.disabled = !globalData || !startDate || !endDate;
        }
    }

    function saveCurrentData() {
        const nameInput = document.getElementById('save-data-name');
        const startDate = document.getElementById('global-start-date')?.value;
        const endDate = document.getElementById('global-end-date')?.value;

        if (!nameInput || !nameInput.value.trim()) {
            alert('Lütfen bir kayıt adı girin!');
            return;
        }

        if (!globalData || !startDate || !endDate) {
            alert('Kaydedilecek veri bulunamadı!');
            return;
        }

        // Get saved data list
        let savedData = JSON.parse(localStorage.getItem('savedDataList') || '[]');

        // Create new entry
        const newEntry = {
            id: Date.now().toString(),
            name: nameInput.value.trim(),
            startDate: startDate,
            endDate: endDate,
            savedAt: new Date().toISOString(),
            data: {
                data: globalData.data,
                selectivity: globalData.selectivity,
                shift_stats: globalData.shift_stats,
                daily_shift_stats: globalData.daily_shift_stats || {}
            },
            sequenceData: null // Will be fetched when loaded
        };

        // Add to list
        savedData.unshift(newEntry);

        // Save to localStorage (limit to 50 entries to avoid storage issues)
        if (savedData.length > 50) {
            savedData = savedData.slice(0, 50);
        }

        localStorage.setItem('savedDataList', JSON.stringify(savedData));

        // Clear name input
        nameInput.value = '';

        // Reload list
        loadSavedDataList();

        // Show success message
        alert('Veri başarıyla kaydedildi!');
    }

    function loadSavedDataList() {
        const listContainer = document.getElementById('saved-data-list');
        if (!listContainer) return;

        allSavedData = JSON.parse(localStorage.getItem('savedDataList') || '[]');

        // Apply current search filter if any
        const searchInput = document.getElementById('my-data-search-input');
        const searchTerm = searchInput ? searchInput.value.trim() : '';
        filterSavedDataList(searchTerm);
    }

    function filterSavedDataList(searchTerm) {
        const listContainer = document.getElementById('saved-data-list');
        if (!listContainer) return;

        if (allSavedData.length === 0) {
            listContainer.innerHTML = '<p class="text-muted text-center py-4">Henüz kaydedilmiş veri yok.</p>';
            updateMyDataResultCount(0);
            return;
        }

        // Filter data
        let filteredData = allSavedData;
        if (searchTerm) {
            const term = searchTerm.toLowerCase();
            filteredData = allSavedData.filter(entry => {
                const name = entry.name.toLowerCase();
                const dateRange = `${new Date(entry.startDate).toLocaleDateString('tr-TR')} - ${new Date(entry.endDate).toLocaleDateString('tr-TR')}`.toLowerCase();
                const savedDate = new Date(entry.savedAt).toLocaleString('tr-TR').toLowerCase();
                return name.includes(term) || dateRange.includes(term) || savedDate.includes(term);
            });
        }

        if (filteredData.length === 0) {
            listContainer.innerHTML = '<p class="text-muted text-center py-4">Arama kriterlerine uygun veri bulunamadı.</p>';
            updateMyDataResultCount(0);
            return;
        }

        listContainer.innerHTML = filteredData.map(entry => {
            const savedDate = new Date(entry.savedAt).toLocaleString('tr-TR');
            const dateRange = `${new Date(entry.startDate).toLocaleDateString('tr-TR')} - ${new Date(entry.endDate).toLocaleDateString('tr-TR')}`;
            const hasSequenceData = entry.sequenceData ? '<span class="badge bg-success">Sequence</span>' : '';

            return `
                <div class="card mb-3 saved-data-item" data-id="${entry.id}">
                    <div class="card-body">
                        <div class="d-flex justify-content-between align-items-start">
                            <div class="flex-grow-1">
                                <h6 class="mb-1">
                                    ${entry.name} 
                                    ${hasSequenceData}
                                </h6>
                                <p class="text-muted small mb-1">
                                    <i class="bi bi-calendar"></i> ${dateRange}
                                </p>
                                <p class="text-muted small mb-0">
                                    <i class="bi bi-clock"></i> ${savedDate}
                                </p>
                            </div>
                            <div class="d-flex gap-2">
                                <button class="btn btn-sm btn-primary load-data-btn" data-id="${entry.id}">
                                    <i class="bi bi-download"></i> Yükle
                                </button>
                                <button class="btn btn-sm btn-success export-excel-btn" data-id="${entry.id}" title="Excel olarak indir">
                                    <i class="bi bi-file-earmark-excel"></i> Excel
                                </button>
                                <button class="btn btn-sm btn-outline-warning refresh-data-btn" data-id="${entry.id}" data-start="${entry.startDate}" data-end="${entry.endDate}">
                                    <i class="bi bi-arrow-clockwise"></i> Yenile
                                </button>
                                <button class="btn btn-sm btn-outline-danger delete-data-btn" data-id="${entry.id}">
                                    <i class="bi bi-trash"></i>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        updateMyDataResultCount(filteredData.length);

        // Add event listeners
        document.querySelectorAll('.load-data-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = e.target.closest('.load-data-btn').dataset.id;
                loadSavedData(id);
            });
        });

        document.querySelectorAll('.export-excel-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = e.target.closest('.export-excel-btn').dataset.id;
                exportDataToExcel(id);
            });
        });

        document.querySelectorAll('.refresh-data-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const startDate = e.target.closest('.refresh-data-btn').dataset.start;
                const endDate = e.target.closest('.refresh-data-btn').dataset.end;
                // Set dates and force fetch
                const startDateInput = document.getElementById('global-start-date');
                const endDateInput = document.getElementById('global-end-date');
                if (startDateInput) startDateInput.value = startDate;
                if (endDateInput) endDateInput.value = endDate;
                fetchGlobalData(true); // Force fetch from API
            });
        });

        document.querySelectorAll('.delete-data-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = e.target.closest('.delete-data-btn').dataset.id;
                deleteSavedData(id);
            });
        });
    }

    function updateMyDataResultCount(count) {
        const countEl = document.getElementById('my-data-result-count');
        if (countEl) {
            countEl.textContent = count;
        }
    }

    function exportDataToExcel(id) {
        const savedData = JSON.parse(localStorage.getItem('savedDataList') || '[]');
        const entry = savedData.find(e => e.id === id);

        if (!entry) {
            alert('Veri bulunamadı!');
            return;
        }

        if (!window.XLSX) {
            alert('Excel kütüphanesi yüklenemedi!');
            return;
        }

        try {
            // Create a new workbook
            const wb = XLSX.utils.book_new();

            // Main data sheet
            if (entry.data && entry.data.data && entry.data.data.length > 0) {
                const ws = XLSX.utils.json_to_sheet(entry.data.data);
                XLSX.utils.book_append_sheet(wb, ws, 'Ana Veri');
            }

            // Sequence data sheet
            if (entry.sequenceData && entry.sequenceData.length > 0) {
                const seqWs = XLSX.utils.json_to_sheet(entry.sequenceData);
                XLSX.utils.book_append_sheet(wb, seqWs, 'Sequence Data');
            }

            // Summary sheet
            const summaryData = [
                ['Kayıt Adı', entry.name],
                ['Başlangıç Tarihi', entry.startDate],
                ['Bitiş Tarihi', entry.endDate],
                ['Kayıt Tarihi', new Date(entry.savedAt).toLocaleString('tr-TR')],
                ['Selectivity', entry.data.selectivity || 'N/A'],
                ['Toplam Kayıt', entry.data.data ? entry.data.data.length : 0]
            ];

            const summaryWs = XLSX.utils.aoa_to_sheet(summaryData);
            XLSX.utils.book_append_sheet(wb, summaryWs, 'Özet');

            // Shift stats sheet
            if (entry.data.shift_stats) {
                const shiftStatsData = [];
                shiftStatsData.push(['Vardiya', 'Maks Selectivity', 'Min Selectivity', 'Ortalama', 'Girişler', 'Çıkışlar', 'Benzersiz Araç', 'Toplam Kayıt', 'Ters', 'Monotone', 'Düz', 'Plus']);

                Object.entries(entry.data.shift_stats).forEach(([shift, stats]) => {
                    shiftStatsData.push([
                        shift,
                        stats.max_selectivity || 0,
                        stats.min_selectivity || 0,
                        stats.avg_selectivity || 0,
                        stats.entries || 0,
                        stats.exits || 0,
                        stats.unique_vehicles || 0,
                        stats.total_records || 0,
                        stats.ters || 0,
                        stats.monotone || 0,
                        stats.duz || 0,
                        stats.plus || 0
                    ]);
                });

                const shiftWs = XLSX.utils.aoa_to_sheet(shiftStatsData);
                XLSX.utils.book_append_sheet(wb, shiftWs, 'Vardiya İstatistikleri');
            }

            // Generate filename
            const filename = `${entry.name.replace(/[^a-z0-9]/gi, '_')}_${entry.startDate}_${entry.endDate}.xlsx`;

            // Write file
            XLSX.writeFile(wb, filename);

        } catch (err) {
            console.error('Excel export hatası:', err);
            alert('Excel dosyası oluşturulurken hata oluştu!');
        }
    }

    function loadSavedData(id) {
        const savedData = JSON.parse(localStorage.getItem('savedDataList') || '[]');
        const entry = savedData.find(e => e.id === id);

        if (!entry) {
            alert('Veri bulunamadı!');
            return;
        }

        // Set dates in sidebar
        const startDateInput = document.getElementById('global-start-date');
        const endDateInput = document.getElementById('global-end-date');

        if (startDateInput) startDateInput.value = entry.startDate;
        if (endDateInput) endDateInput.value = entry.endDate;

        // Load data
        globalData = {
            data: entry.data.data,
            selectivity: entry.data.selectivity,
            shift_stats: entry.data.shift_stats,
            daily_shift_stats: entry.data.daily_shift_stats || {}
        };
        allData = entry.data.data || [];

        // Load sequence data if available
        if (entry.sequenceData) {
            updateSequenceChart(entry.sequenceData);
        } else {
            // If sequence data not saved, fetch it
            fetchSequenceData(entry.startDate, entry.endDate);
        }

        // Update current selectivity
        const selectivityValue = document.getElementById('current-selectivity-value');
        const selectivityDiv = document.getElementById('sidebar-selectivity');
        if (selectivityValue && entry.data.selectivity !== undefined) {
            selectivityValue.textContent = entry.data.selectivity;
            if (selectivityDiv) selectivityDiv.style.display = 'block';
        }

        // Update current page based on where we are
        if (currentPage === 'home') {
            populateDayFilter(allData);
            updateChart();
        } else if (currentPage === 'table') {
            populateTable(allData);
            updateTablePageCharts();
        } else if (currentPage === 'selectivity') {
            populateDayFilterForSelectivity(allData);
            updateSelectivityDisplay();
        } else {
            // If on my-data page, switch to home
            const homeMenuItem = document.querySelector('.menu-item[data-target="home"]');
            if (homeMenuItem) {
                homeMenuItem.click();
            }
        }

        // Show success message
        alert('Veri başarıyla yüklendi!');
    }

    function deleteSavedData(id) {
        if (!confirm('Bu veriyi silmek istediğinize emin misiniz?')) {
            return;
        }

        let savedData = JSON.parse(localStorage.getItem('savedDataList') || '[]');
        const entry = savedData.find(e => e.id === id);

        if (entry) {
            // Also delete from cache
            const cacheKey = `data_cache_${entry.startDate}_${entry.endDate}`;
            localStorage.removeItem(cacheKey);
        }

        savedData = savedData.filter(e => e.id !== id);
        localStorage.setItem('savedDataList', JSON.stringify(savedData));

        loadSavedDataList();
    }

    function clearAllSavedData() {
        if (!confirm('Tüm kaydedilmiş verileri ve cache\'i silmek istediğinize emin misiniz? Bu işlem geri alınamaz!')) {
            return;
        }

        // Get all saved data to clear cache
        const savedData = JSON.parse(localStorage.getItem('savedDataList') || '[]');
        savedData.forEach(entry => {
            const cacheKey = `data_cache_${entry.startDate}_${entry.endDate}`;
            localStorage.removeItem(cacheKey);
        });

        // Clear saved data list
        localStorage.removeItem('savedDataList');
        loadSavedDataList();
        alert('Tüm veriler ve cache silindi!');
    }

    function printCharts() {
        // Get filter information
        const dayFilter = document.getElementById('day-filter');
        const timeIntervalFilter = document.getElementById('time-interval-filter');
        const startDateInput = document.getElementById('global-start-date');
        const endDateInput = document.getElementById('global-end-date');

        const canvas_t6 = document.getElementById("sequence-chart");
        const sequenceChartImage = canvas_t6.toDataURL("image/png", 1.0);

        const dayFilterText = dayFilter ? dayFilter.options[dayFilter.selectedIndex].text : 'Tüm Günler';
        const timeIntervalText = timeIntervalFilter ? timeIntervalFilter.options[timeIntervalFilter.selectedIndex].text : 'Ham Veri (Tümü)';
        const startDate = startDateInput ? startDateInput.value : '';
        const endDate = endDateInput ? endDateInput.value : '';

        // Get chart images
        const chartImages = [];
        const chartTitles = [];
        const chartAverages = [];

        // Chart 1: All Shifts
        if (chartInstance) {
            try {
                const canvas = document.getElementById('selectivity-chart');
                const img1 = canvas ? canvas.toDataURL('image/png') : null;
                if (img1) {
                    chartImages.push(img1);
                    chartTitles.push('SELECTIVITY');
                    const avg1 = document.getElementById('all-shifts-avg-label')?.textContent || 'Ortalama: -';
                    chartAverages.push(avg1);
                }
            } catch (e) {
                console.error('Error getting chart 1 image:', e);
            }
        }

        // Chart 2-4: Individual Shifts
        const shifts = ['1. Vardiya', '2. Vardiya', '3. Vardiya'];
        shifts.forEach((shiftName, index) => {
            if (homeShiftCharts[shiftName]) {
                try {
                    const canvasId = `selectivity-chart-shift-${index + 1}`;
                    const canvas = document.getElementById(canvasId);
                    const img = canvas ? canvas.toDataURL('image/png') : null;
                    if (img) {
                        chartImages.push(img);
                        chartTitles.push(`${shiftName}`);
                        const avgEl = document.getElementById(`shift-${index + 1}-avg-label`);
                        const avg = avgEl ? avgEl.textContent : 'Ortalama: -';
                        chartAverages.push(avg);
                    }
                } catch (e) {
                    console.error(`Error getting chart ${index + 1} image:`, e);
                }
            }
        });

        if (chartImages.length === 0) {
            alert('Yazdırılacak grafik bulunamadı!');
            return;
        }

        // Create print window
        const printWindow = window.open('', '_blank');
        const dateRange = startDate && endDate
            ? `${new Date(startDate).toLocaleDateString('tr-TR')} - ${new Date(endDate).toLocaleDateString('tr-TR')}`
            : 'Tarih aralığı belirtilmemiş';

        printWindow.document.write(`
                <!DOCTYPE html>
                <html lang="tr">
                <head>
                    <meta charset="UTF-8">
                    <meta name="viewport" content="width=device-width, initial-scale=1.0">
                    <title>Selectivity Analiz Raporu</title>
                    <style>
                        @page {
                        }
                        * {
                            margin: 0;
                            padding: 0;
                            box-sizing: border-box;
                        }
                        body {
                            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                            font-size: 12px;
                            color: #000;
                            background: #fff;
                            padding: 20px;
                        }
                        .print-header {
                            display: flex;
                            justify-content: space-between;
                            align-items: center;
                            margin-bottom: 15px;
                            padding-bottom: 10px;
                            border-bottom: 2px solid #000;
                        }
                        .print-header h1 {
                            font-size: 18px;
                            font-weight: 700;
                            color: #000;
                        }
                        .print-header .info {
                            display: grid;
                            grid-template-columns: 1fr 1fr; /* 2 sütun */
                            gap: 8px 20px;                  /* satır ve sütun arası boşluk */
                            font-size: 12px;
                            line-height: 1.4;
                        }
                        .print-chart {
                            page-break-inside: avoid;
                            margin-bottom: 15px;
                            padding: 10px;
                            border: 1px solid #ddd;
                        }
                        .print-chart-title {
                            font-size: 13px;
                            font-weight: 600;
                            margin-bottom: 5px;
                            color: #000;
                        }
                        .print-chart-average {
                            font-size: 11px;
                            color: #555;
                            margin-bottom: 8px;
                        }
                        .print-chart img {
                            width: 100%;
                            height: auto;
                            max-height: 190px; /* A3 yatayda daha uygun */
                            object-fit: contain;
                            display: block;
                            background: #fff;
                        }
                        .chart-header {
                            display: flex;
                            justify-content: space-between; /* başlık solda, legend sağda */
                            align-items: flex-start;
                            margin-bottom: 15px;
                        }


                        .print-chart-title {
                            font-size: 16px;
                            font-weight: 700;
                            }


                                                    #custom-legend {
                            display: flex;
                            gap: 20px;           /* kutular arası boşluk */
                            }

                            .legend-item {
                            display: flex;
                            flex-direction: column; /* label üstte, kutu altta */
                            align-items: center;
                            }

                            .legend-label {
                            font-size: 14px;
                            font-weight: 600;
                            margin-bottom: 5px;
                            }

                            .legend-box {
                            width: 20px;
                            height: 20px;
                            display: block;
                            }

                        .legend-box1 { background-color: #2563eb; } /* T6 */
                        .legend-box2 { background-color: #10b981; } /* P3 */
                        .legend-box3 { background-color: #f59e0b; } /* P9 */

                        @media print {
                        #sequence-chart {
                            width: 100% !important;
                            height: 600px !important;
                        }
                        }

                    </style>
                </head>
                <body>
                    <div class="print-header">
                        <h1>SELECTIVITY ANALİZ RAPORU</h1>
                        <div class="info">
                            <div><strong>Tarih Aralığı:</strong> ${dateRange}</div>
                            <div><strong>Gün Filtresi:</strong> ${dayFilterText}</div>
                            <div><strong>Zaman Aralığı:</strong> ${timeIntervalText}</div>
                            <div><strong>Oluşturulma Tarihi:</strong> ${new Date().toLocaleString('tr-TR')}</div>
                        </div>
                    </div>
                `);

        chartImages.forEach((img, index) => {
            printWindow.document.write(`
                        <div class="print-chart">
                        <div class="chart-info-h">
                            <div class="print-chart-title">${chartTitles[index]}</div>
                            <div class="print-chart-average">${chartAverages[index]}</div>
                        </div>
                            <img src="${img}" alt="${chartTitles[index]}">
                        </div>
                    `);
        });

        printWindow.document.write(`
                    <div class="print-chart">
                        <div class="chart-header">
                            <div class="print-chart-title">Sequence Chart</div>
                            <div id="custom-legend">
                            <div class="legend-item">
                                <span class="legend-label">T6</span>
                                <span class="legend-box legend-box1"></span>
                            </div>
                            <div class="legend-item">
                                <span class="legend-label">P3</span>
                                <span class="legend-box legend-box2"></span>
                            </div>
                            <div class="legend-item">
                                <span class="legend-label">P9</span>
                                <span class="legend-box legend-box3"></span>
                            </div>
                            </div>
                        </div>
                        <img src="${sequenceChartImage}" alt="Sequence Chart">
                        </div>
                </body>
                </html>
                `);

        printWindow.document.close();
        setTimeout(() => {
            printWindow.print();
        }, 500);

    }

    function initializeSelectivityPage() {
        currentPage = 'selectivity';

        // Setup day filter
        const dayFilter = document.getElementById('selectivity-day-filter');
        if (dayFilter) {
            dayFilter.addEventListener('change', updateSelectivityDisplay);
        }

        // Setup print button
        const printBtn = document.getElementById('print-selectivity-btn');
        if (printBtn) {
            printBtn.addEventListener('click', printSelectivityCharts);
        }

        // If we have global data, populate the page
        if (globalData) {
            populateDayFilterForSelectivity(globalData.data);
            updateSelectivityDisplay();
        }
    }

    function printSelectivityCharts() {
        // Get the bento grid and chart elements
        const bentoGrid = document.getElementById('selectivity-bento-grid');
        const bg02ChartCanvas = document.getElementById('bg02-chart');

        if (!bentoGrid) return;

        // Create print window
        const printWindow = window.open('', '_blank');

        // Get the current date for the report
        const currentDate = new Date().toLocaleDateString('tr-TR');

        // Get daily stats from globalData
        const dailyStats = (globalData && globalData.daily_shift_stats) || {};
        const days = Object.keys(dailyStats).slice(1, -1); // Trim first and last day

        // Write HTML content to print window
        printWindow.document.write(`
        <!DOCTYPE html>
        <html lang="tr">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Selectivity Analiz Raporu</title>
            <style>
                * {
                    margin: 0;
                    padding: 0;
                    box-sizing: border-box;
                }
                body {
                    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
                    font-size: 8px;
                    color: #2c3e50;
                    background: #fff;
                    padding: 8mm;
                    line-height: 1.1;
                }
                .print-header {
                    text-align: center;
                    margin-bottom: 4mm;
                    padding-bottom: 3mm;
                    border-bottom: 1px solid #e0e0e0;
                }
                .print-header h1 {
                    font-size: 14px;
                    font-weight: 700;
                    color: #2c3e50;
                    margin-bottom: 2mm;
                    letter-spacing: 0.5px;
                }
                .print-header .date {
                    font-size: 9px;
                    color: #7f8c8d;
                    font-weight: 500;
                }
                .days-container {
                    display: flex;
                    flex-direction: column;
                    gap: 3mm;
                    margin-bottom: 4mm;
                }
                .day-section {
                    page-break-inside: avoid;
                    display: grid;
                    grid-template-columns: 40px 1fr; /* Sol 40px dik başlık, sağ taraf shift container */
                    gap: 5px;
                    align-items: stretch;
                }
                /* Günü gösteren dikey yazı */
                .day-title {
                    writing-mode: vertical-rl;
                    transform: rotate(180deg); /* Yazı yukarıdan aşağı okunur */
                    text-align: center;
                    font-size: 14px;
                    font-weight: bold;
                    color: #000;
                    padding: 8px 0;
                    border-radius: 6px;
                    height: 100%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }
                .shifts-container {
                    display: flex;
                    gap: 2mm;
                    justify-content: space-between;
                }
                .shift-card {
                    flex: 1;
                    background: #f8f9fa;
                    border: 1px solid #e9ecef;
                    border-radius: 6px;
                    padding: 3mm;
                    box-shadow: 0 1px 3px rgba(0,0,0,0.1);
                }
                .shift-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    margin-bottom: 2mm;
                    padding-bottom: 1mm;
                    border-bottom: 1px solid #dee2e6;
                }
                .shift-name {
                    font-size: 9px;
                    font-weight: 600;
                    color: #495057;
                    text-transform: uppercase;
                    letter-spacing: 0.2px;
                }
                .shift-avg {
                    font-size: 12px;
                    font-weight: 700;
                    color: #e74c3c;
                    background: white;
                    padding: 1mm 2mm;
                    border-radius: 12px;
                    border: 1px solid #e74c3c;
                }
                .stats-grid {
                    display: grid;
                    grid-template-columns: repeat(4, 1fr);
                    gap: 1mm;
                    margin-bottom: 2mm;
                }
                .stat-item {
                    text-align: center;
                    padding: 1mm;
                    background: white;
                    border-radius: 3px;
                    border: 1px solid #f1f3f4;
                }
                .stat-label {
                    font-size: 5px;
                    color: #6c757d;
                    font-weight: 600;
                    text-transform: uppercase;
                    letter-spacing: 0.1px;
                    margin-bottom: 0.5mm;
                }
                .stat-value {
                    font-size: 7px;
                    font-weight: 700;
                    color: #2c3e50;
                }
                .mask-stats {
                    display: grid;
                    grid-template-columns: repeat(4, 1fr);
                    gap: 0.5mm;
                    background: white;
                    padding: 1mm;
                    border-radius: 3px;
                    border: 1px solid #f1f3f4;
                }
                .mask-item {
                    text-align: center;
                }
                .mask-label {
                    font-size: 5px;
                    color: #6c757d;
                    font-weight: 600;
                    text-transform: uppercase;
                    margin-bottom: 0.3mm;
                }
                .mask-value {
                    font-size: 7px;
                    font-weight: 700;
                    color: #2c3e50;
                }
                .chart-container {
                    margin-top: 4mm;
                    padding: 3mm;
                    page-break-inside: avoid;
                }
                .chart-title {
                    text-align: center;
                    font-weight: 600;
                    font-size: 10px;
                }
                .chart-img {
                    width: 100%;
                    height: auto;
                    display: block;
                    max-height: 50mm;
                }
                .legend-mask-container {
                    display: flex;
                    justify-content: center;      /* başlığı ortaya alır */
                    align-items: center;
                    position: relative;           /* sağa item koymak için gerekli */
                    margin-bottom: 10px;
                }
                .legend-mask-item-container {
                        position: absolute;
                        right: 0;                     /* sağ tarafa sabitler */
                        display: flex;
                        gap: 12px;                    /* itemlar yan yana */
                }
                .legend-mask-item {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 1px;
                }

                .legend-color {
                    width: 10px;
                    height: 10px;
                    border-radius: 2px;
                    display: inline-block;
                }

                /* Mask türü renkleri */
                .legend-reverse {
                    background-color: #667eea;   /* kırmızı */
                }
                .legend-plus {
                    background-color: #4facfe;   /* sarı */
                }
                .legend-flat {
                    background-color: #f093fb;   /* mavi */
                }
                .legend-monotone {
                    background-color: #764ba2;   /* yeşil */
                }

                .legend-label {
                    font-size: 7px;
                    color: #000;
                }
                @media print {
                    body {
                        padding: 0;
                        font-size: 7px;
                    }
                    .days-container {
                        gap: 2mm;
                    }
                    .shift-card {
                        padding: 2mm;
                    }
                }
            </style>
        </head>
        <body>
            <div class="print-header">
                <h1>SELECTIVITY ANALİZ RAPORU</h1>
            </div>
            <div class="days-container">
    `);

        // Add daily stats with shifts side by side
        days.forEach(day => {
            const dayStats = dailyStats[day];

            printWindow.document.write(`
            <div class="day-section">
                <div class="day-title">${day}</div>
                <div class="shifts-container">
        `);

            // Add each shift card for this day
            ['1. Vardiya', '2. Vardiya', '3. Vardiya'].forEach(shiftName => {
                const shiftStat = dayStats[shiftName] || getDefaultShiftStat();

                printWindow.document.write(`
                <div class="shift-card">
                    <div class="shift-header">
                        <div class="shift-name">${shiftName}</div>
                        <div class="shift-avg">${shiftStat.avg_selectivity || '0.00'}</div>
                    </div>
                    
                    <div class="stats-grid">
                        <div class="stat-item">
                            <div class="stat-label">Maks</div>
                            <div class="stat-value">${shiftStat.max_selectivity || 0}</div>
                        </div>
                        <div class="stat-item">
                            <div class="stat-label">Min</div>
                            <div class="stat-value">${shiftStat.min_selectivity || 0}</div>
                        </div>
                        <div class="stat-item">
                            <div class="stat-label">Giriş</div>
                            <div class="stat-value">${shiftStat.entries || 0}</div>
                        </div>
                        <div class="stat-item">
                            <div class="stat-label">Çıkış</div>
                            <div class="stat-value">${shiftStat.exits || 0}</div>
                        </div>
                    </div>
                    
                    <div class="mask-stats">
                        <div class="mask-item">
                            <div class="mask-label">Ters</div>
                            <div class="mask-value">${shiftStat.ters || 0}</div>
                        </div>
                        <div class="mask-item">
                            <div class="mask-label">Mono</div>
                            <div class="mask-value">${shiftStat.monotone || 0}</div>
                        </div>
                        <div class="mask-item">
                            <div class="mask-label">Düz</div>
                            <div class="mask-value">${shiftStat.duz || 0}</div>
                        </div>
                        <div class="mask-item">
                            <div class="mask-label">Plus</div>
                            <div class="mask-value">${shiftStat.plus || 0}</div>
                        </div>
                    </div>
                </div>
            `);
            });

            printWindow.document.write(`
                </div>
            </div>
        `);
        });

        printWindow.document.write(`</div>`); // Close days-container

        // Add chart if it exists
        if (bg02ChartCanvas && bg02Chart) {
            try {
                const chartImage = bg02ChartCanvas.toDataURL('image/png');
                printWindow.document.write(`
                <div class="chart-container">
                    <div class="legend-mask-container">
                        <div class="chart-title">MASKE DAĞILIMI GRAFİĞİ</div>

                        <div class="legend-mask-item-container">
                            <div class="legend-mask-item">
                                <span class="legend-label">Ters</span>
                                <span class="legend-color legend-reverse"></span> 
                            </div>

                            <div class="legend-mask-item">
                                <span class="legend-label">Plus</span>
                                <span class="legend-color legend-plus"></span>
                                
                            </div>

                            <div class="legend-mask-item">
                                <span class="legend-label">Düz</span>
                                <span class="legend-color legend-flat"></span>                            
                            </div>

                            <div class="legend-mask-item">
                                <span class="legend-label">Monotone</span>
                                <span class="legend-color legend-monotone"></span>                            
                            </div>
                        </div>
                    </div>
                    <img src="${chartImage}" class="chart-img" alt="Maske Dağılımı Grafiği">
                </div>
            `);
            } catch (e) {
                console.error('Chart image creation failed:', e);
            }
        }

        // Helper function for default stats
        printWindow.document.write(`
        <script>
            function getDefaultShiftStat() {
                return {
                    avg_selectivity: '0.00',
                    max_selectivity: 0,
                    min_selectivity: 0,
                    entries: 0,
                    exits: 0,
                    unique_vehicles: 0,
                    ters: 0,
                    monotone: 0,
                    duz: 0,
                    plus: 0
                };
            }
        </script>
    `);

        // Close the HTML document
        printWindow.document.write(`
        </body>
        </html>
    `);

        // Close the document and print
        printWindow.document.close();
        setTimeout(() => {
            printWindow.print();
            printWindow.onafterprint = function () {
                printWindow.close();
            };
        }, 500);
    }


    
});
