document.querySelectorAll("[data-date]").forEach(function(element){
  element.textContent = new Date().toLocaleDateString("id-ID", {
    day:"2-digit", month:"long", year:"numeric"
  });
});

function filterTable(){
  const q = document.getElementById("cari").value.toLowerCase();
  document.querySelectorAll("#tabel tbody tr").forEach(function(row){
    if(row.classList.contains("empty-state")) return;
    row.style.display = row.innerText.toLowerCase().includes(q) ? "" : "none";
  });
}
