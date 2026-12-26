// ============================================================
// プリセットプレイリスト
// ------------------------------------------------------------
// ★曲を追加・変更したいときは、このファイルのリストを編集するだけです。
// 1行ごとに { title: "曲名", artist: "アーティスト名", videoId: "YouTubeの動画ID", reading: "曲名のひらがな読み" }
// の形で書きます。reading は任意です。あると、漢字の曲名をひらがなで
// 入力した場合（例：「白日」→「はくじつ」）も正解になります。
//
// videoId とは、YouTubeのURLの「v=」の後ろの部分です。
// 例：https://www.youtube.com/watch?v=x8VYWazR5mE → videoId は "x8VYWazR5mE"
// 公式MVの動画を使うのがおすすめです。埋め込みが禁止されている動画や
// 削除・非公開になった動画は再生できないので、その場合はこのリストから外してください。
// ============================================================

const PRESET_PLAYLIST = [
  { title: "夜に駆ける", artist: "YOASOBI", videoId: "x8VYWazR5mE", reading: "よるにかける" },
  { title: "Lemon", artist: "米津玄師", videoId: "SX_ViT4Ra7k", reading: "れもん" },
  { title: "Pretender", artist: "Official髭男dism", videoId: "TQ8WlA2GXbk", reading: "ぷりてんだー" },
  { title: "マリーゴールド", artist: "あいみょん", videoId: "0xSiBpUdW4E", reading: "まりーごーるど" },
  { title: "白日", artist: "King Gnu", videoId: "ony539T074w", reading: "はくじつ" },
  { title: "紅蓮華", artist: "LiSA", videoId: "CwkzK-F0Y00", reading: "ぐれんげ" },
  { title: "青と夏", artist: "Mrs. GREEN APPLE", videoId: "m34DPnRUfMU", reading: "あおとなつ" },
  { title: "怪獣の花唄", artist: "Vaundy", videoId: "UM9XNpgrqVk", reading: "かいじゅうのはなうた" },
  { title: "きらり", artist: "藤井 風", videoId: "TcLLpZBWsck", reading: "きらり" },
  { title: "恋", artist: "星野源", videoId: "jhOVibLEDhA", reading: "こい" },
];
