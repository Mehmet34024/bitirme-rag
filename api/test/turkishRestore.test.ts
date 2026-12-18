// Türkçe karaktersiz soru düzeltme (canlı deneme bulgusu, 18.12.2026). Saf fonksiyonlar; DB gerekmez.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildVocabulary, restoreTurkish, foldTr } from "../src/retrieval/turkishRestore.ts";

const vocab = buildVocabulary([
  "Yarıyıl sonu sınavları ve bütünleme sınavları", "Bütünleme haftası", "2021 MÜFREDATI öğrenciler",
  "Öğrenci işe başlama", "ise ise ise", "sınav sınav", "Yatay Geçiş başvurusu",
]);

test("ASCII katlama Türkçe harfleri düz harfe indirir", () => {
  assert.equal(foldTr("çğıöşü"), "cgiosu");
  assert.equal(foldTr("ÇĞÖŞÜ"), "cgosu");   // küçük harfli girdiyle kullanılır; büyük Türkçe harf de küçük düz harfe iner
});

test("Türkçe karaktersiz soru külliyat sözcükleriyle düzeltilir", () => {
  assert.equal(restoreTurkish("final sinavlari ne zaman", vocab), "final sınavları ne zaman");
  assert.equal(restoreTurkish("butunleme haftasi", vocab), "bütünleme haftası");
  assert.equal(restoreTurkish("2021 MUFREDATI", vocab), "2021 müfredatı");
});

test("külliyatta daha sık geçen ASCII sözcük korunur (ise > işe)", () => {
  assert.equal(restoreTurkish("ise baslama", vocab), "ise başlama");
});

test("soruda Türkçe harf varsa hiç dokunulmaz; bilinmeyen sözcük aynen kalır", () => {
  assert.equal(restoreTurkish("sinav ne zaman, öğrenci?", vocab), "sinav ne zaman, öğrenci?");
  assert.equal(restoreTurkish("Ara rapor ne zmn?", vocab), "Ara rapor ne zmn?");
});
