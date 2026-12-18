// "Neler sorabilirim?" içeriği. Örnek soruların HER BİRİ 18.12.2026'da gerçek API'de denendi ve cevap kaynakla doğrulandı
// (yatay geçiş puan formülü sorusu alıntı doğrulamasından geçmediği için bilerek konmadı). Belge adları/bağlantıları canlı
// GET /documents'tan gelir; burada yalnız belge kimlikleri var.
export interface CoverageTopic { title: string; summary: string; questions: string[]; documentIds: string[] }

export const COVERAGE_TOPICS: CoverageTopic[] = [
  {
    title: "Bitirme projesi",
    summary: "2026-2027 Güz takvimi (ara rapor, kitapçık, sunum), müfredat ve derse göre tarihler, yönerge kuralları.",
    questions: [
      "2021 müfredatındayım, Bitirme I alıyorum. Birinci ara rapor ne zaman?",
      "2018 müfredatına tabiyim, birinci ara raporu en geç ne zaman danışmana vermeliyim?",
      "Ara rapor ne zaman?",
    ],
    documentIds: ["yazmf-2026-27-guz-bitirme-takvimi", "mf-bitirme-projesi-yonergesi"],
  },
  {
    title: "Staj",
    summary: "Staj süresi, dönemleri, defter ve evrak teslimi, sık sorulan sorular.",
    questions: ["Staj kaç gün?", "Staj hangi yarıyıllardan sonra yapılabilir?", "Öğrenci staj defterini nereye teslim eder?"],
    documentIds: ["mf-staj-yonergesi-guncel", "yazmf-staj-sss"],
  },
  {
    title: "Akademik takvim ve sınavlar",
    summary: "Yarıyıl sonu ve ara sınav tarihleri, kayıt dönemleri (takvimin güncel sürümüne göre).",
    questions: [
      "Yarıyıl sonu sınavları ne zaman başlıyor?",
      "Ara sınavlar ne zaman?",
      "Lisansüstü uluslararası öğrencilerin bahar kesin kayıtları ne zaman başlıyor?",
    ],
    documentIds: ["fu-akademik-takvim-2026-27", "yazmf-ara-sinav-2026-27-guz"],
  },
  {
    title: "Yönetmelik ve yönergeler",
    summary: "Devam zorunluluğu, çift anadal/yandal şartları, UME, yatay geçiş kuralları.",
    questions: [
      "Derse devam zorunluluğu yüzde kaç?",
      "Çift anadal başvurusu için not ortalaması kaç olmalı?",
      "UME dersi en erken hangi yarıyılda alınabilir?",
    ],
    documentIds: ["fu-lisans-egitim-ogretim-yonetmeligi", "fu-cap-yandal-yonergesi", "yazmf-ume-yonergesi", "fu-yatay-gecis-yonergesi"],
  },
];

/** Sistemin cevaplayamayacağı konular (belgelerde yok ya da kişisel veri). */
export const OUT_OF_SCOPE = [
  "Yemekhane, servis, kampüs duyuruları",
  "Yaz okulu tarihleri",
  "Ders içerikleri ve hoca bilgileri",
  "Kişisel bilgiler: not, transkript, devamsızlık durumunuz",
];

/** Panelin altındaki ölçüm özeti. Kaynak: data/eval/sonuclar/tr-erisim-50.json (hibrit + filtre: 36/39, sızıntı 0/27) ve
 *  gun7-insan-kontrol.md "Ek — IDF" (iki koşu: 37/39, 36/39). Ölçüm değişirse burası da güncellenmeli. */
export const MEASUREMENT = {
  setSize: 50,
  recall: "36/39 (%92,3)",
  leaks: "0/27",
  humanAccuracy: "37/39 ve 36/39 (%94,9 / %92,3)",
};
