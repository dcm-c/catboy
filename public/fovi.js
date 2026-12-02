// A fovi.html szkriptje (korábban beágyazva: a tartalombiztonsági irányelv (CSP) miatt külön fájlban van)
// --- DATA ---

// Real absurd proposals from the reports
const proposals = [
    "Javaslat a 'Városháza Kertmozi' ingyenes használatba adására (miközben csődben vagyunk).",
    "MKKP Javaslat: Ha van reinkarnáció, mindenki szülessen újjá meztelen kismacskaként.",
    "Sziget Fesztivál Ultimátum: 'Vagy aláírjátok most, vagy nem lesz fesztivál 2026-ban!'",
    "A közösségi költségvetés leállítása (Vitézy javaslata), amit Karácsony támogatott, a Kutyapárt ellenzett.",
    "Rendszerváltás a parkolásban: Ahol sokat szabálytalankodnak, ott szüntessük meg a parkolást!",
    "Ajándékozási napirend: Lego birodalmi lépegető átadása jegyzőkönyvön kívül."
];

// Budget Chart Logic
let fideszPresent = true;
let budgetChart;

function initChart() {
    const ctx = document.getElementById('budgetChart').getContext('2d');
    budgetChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: ['Szükséges Többség', 'Karácsony Koalíciója', 'Ellenzék (Fidesz+Egyéb)'],
            datasets: [{
                label: 'Szavazatok',
                data: [17, 16, 17], // Initial stalemate
                backgroundColor: ['#e5e7eb', '#059669', '#ea580c'],
                borderWidth: 2,
                borderColor: 'black'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: { enabled: false }
            },
            scales: {
                y: { beginAtZero: true, max: 35 }
            }
        }
    });
}

function toggleFidesz() {
    fideszPresent = !fideszPresent;
    const statusText = document.getElementById('statusText');

    if (!fideszPresent) {
        // Fidesz walks out
        budgetChart.data.datasets[0].data = [11, 16, 3]; // Majority threshold drops because total present drops
        budgetChart.data.labels[2] = 'Ellenzék (Fidesz KIVONULT)';
        budgetChart.data.datasets[0].backgroundColor = ['#e5e7eb', '#059669', '#9ca3af'];
        statusText.innerHTML = "🔴 HOPPÁ! A Fidesz kivonult. A 16 szavazat hirtelen elég lett a többséghez!";
        statusText.className = "mt-4 text-lg font-bold text-green-600 animate-bounce";
    } else {
        // Fidesz returns
        budgetChart.data.datasets[0].data = [17, 16, 17];
        budgetChart.data.labels[2] = 'Ellenzék (Fidesz+Egyéb)';
        budgetChart.data.datasets[0].backgroundColor = ['#e5e7eb', '#059669', '#ea580c'];
        statusText.innerHTML = "Jelenleg: Mindenki bent van. Nincs többség (Patthelyzet).";
        statusText.className = "mt-4 text-sm font-bold text-gray-500";
    }
    budgetChart.update();
}

function generateProposal() {
    const container = document.getElementById('proposalText');
    // Flash effect
    container.parentElement.classList.add('bg-white');
    setTimeout(() => container.parentElement.classList.remove('bg-white'), 100);

    const random = proposals[Math.floor(Math.random() * proposals.length)];
    container.innerText = random;
}

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    initChart();
});

// A beágyazott onclick helyett (CSP): eseményfigyelők
document.addEventListener('DOMContentLoaded', function () {
    var f = document.getElementById('btnFidesz');
    if (f) f.addEventListener('click', toggleFidesz);
    var p = document.getElementById('btnProposal');
    if (p) p.addEventListener('click', generateProposal);
});
