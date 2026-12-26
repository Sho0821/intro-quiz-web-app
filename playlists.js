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
//
// プリセットは PRESETS に複数持てます。各プリセットは
// { id, name, description, songs } の形です。
// ============================================================

const PRESETS = [
  {
    id: "jpop",
    name: "J-POP",
    description: "みんなが知ってるJ-POPのヒット曲",
    songs: [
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
    ],
  },
  {
    id: "gakumas",
    name: "学園アイドルマスター",
    description: "初星学園 公式YouTubeチャンネルのリリース曲（MV・リリックビデオ＋Topicチャンネルの音源）。インストゥルメンタル版は含みません。",
    songs: [
      { title: "海奏ララバイ", artist: "秦谷美鈴", videoId: "MRIGyEg6qps", reading: "かいそうららばい" },
      { title: "アンバランス", artist: "有村麻央・雨夜燕", videoId: "kMGWOyHvOi0", reading: "あんばらんす" },
      { title: "メタモルフォーゼ", artist: "氷渡香名江", videoId: "Y_I_NOHVwzI", reading: "めたもるふぉーぜ" },
      { title: "Roar", artist: "十王星南", videoId: "Mdyk3h5-TQE", reading: "ろあー" },
      { title: "Agitato", artist: "花海咲季・葛城リーリヤ・花海佑芽", videoId: "hSg9Yb28vZA", reading: "あじたーと" },
      { title: "め", artist: "篠澤広", videoId: "lYafXo-rjU8", reading: "め" },
      { title: "ねえ、言っちゃうよ。", artist: "初星学園", videoId: "ebTsJRw7e0c", reading: "ねえいっちゃうよ" },
      { title: "クライアイ", artist: "雨夜燕", videoId: "Ik1VyCRlAts", reading: "くらいあい" },
      { title: "歌声は君いろ", artist: "姫崎莉波", videoId: "7i27l7uvTd4", reading: "うたごえはきみいろ" },
      { title: "Kira Kira", artist: "初星学園", videoId: "IwWo55RUPCc", reading: "きらきら" },
      { title: "Choo Choo Choo", artist: "初星学園", videoId: "ZhIlyzx9pK8", reading: "ちゅーちゅーちゅー" },
      { title: "SUGAR FLAVOR", artist: "有村麻央・姫崎莉波", videoId: "z2WzTPOIWkE", reading: "しゅがーふれーばー" },
      { title: "Fragile Heart", artist: "初星学園", videoId: "LNFkXBmr44g", reading: "ふらじゃいるはーと" },
      { title: "Unhappy Light", artist: "初星学園", videoId: "QYgxhkq7Xos", reading: "あんはっぴーらいと" },
      { title: "コンテンポラリのダンス", artist: "初星学園", videoId: "82SGsHkhySg", reading: "こんてんぽらりのだんす" },
      { title: "Top Secret", artist: "初星学園", videoId: "J8fGYM03jsU", reading: "とっぷしーくれっと" },
      { title: "ガラクタロード", artist: "初星学園", videoId: "O9oCfxSJXTY", reading: "がらくたろーど" },
      { title: "金の斧、銀の斧、エメラルドの斧", artist: "花海佑芽", videoId: "YbyjjPC6wUQ", reading: "きんのおのぎんのおのえめらるどのおの" },
      { title: "Campus mode!!", artist: "初星学園", videoId: "l1T_2zCHTk0", reading: "きゃんぱすもーど" },
      { title: "ふわふわ", artist: "藤田ことね", videoId: "yS-fsWrARw8", reading: "ふわふわ" },
      { title: "VEIL", artist: "秦谷美鈴", videoId: "AbxzlgJTM-I", reading: "べーる" },
      { title: "ヨルニテ", artist: "秦谷美鈴", videoId: "X1xcOhkgc4c", reading: "よるにて" },
      { title: "ときめきのソルフェージュ", artist: "初星学園", videoId: "9tMj2ytElGo", reading: "ときめきのそるふぇーじゅ" },
      { title: "真っ白いページと水彩の主人公", artist: "花海佑芽", videoId: "zpDB6GzOXq0", reading: "まっしろいぺーじとすいさいのしゅじんこう" },
      { title: "EGO", artist: "花海咲季", videoId: "-6ukHEaeBzU", reading: "えご" },
      { title: "ときめきエモーション", artist: "葛城リーリヤ・紫雲清夏", videoId: "QulHtowM_6o", reading: "ときめきえもーしょん" },
      { title: "Wildest Flower", artist: "花海咲季", videoId: "iiiLtE4w2pE", reading: "わいるですとふらわー" },
      { title: "冠菊", artist: "花海咲季・葛城リーリヤ・藤田ことね", videoId: "E8G7BMd2a7g", reading: "かむろぎく" },
      { title: "キミとセミブルー", artist: "姫崎莉波・有村麻央・紫雲清夏", videoId: "Z-LWjF5J6Mw", reading: "きみとせみぶるー" },
      { title: "ENDLESS DANCE", artist: "初星学園", videoId: "j38KXTf08Rs", reading: "えんどれすだんす" },
      { title: "わかし・さわがし・スカパンク", artist: "初星学園", videoId: "qmTXRvV7Dk4", reading: "わかしさわがしすかぱんく" },
      { title: "赤裸々", artist: "十王星南", videoId: "afh9Sq0Dtq4", reading: "せきらら" },
      { title: "みちなるひろがる", artist: "倉本千奈・篠澤広", videoId: "qwfpgEhngVI", reading: "みちなるひろがる" },
      { title: "一体いつから", artist: "月村手毬", videoId: "PE_iyDsY5xM", reading: "いったいいつから" },
      { title: "Atmosphere", artist: "葛城リーリヤ", videoId: "R9PEnLmv6zI", reading: "あとますふぃあ" },
      { title: "理論武装して", artist: "雨夜燕", videoId: "0ZWUdwVQOJA", reading: "りろんぶそうして" },
      { title: "見て", artist: "有村麻央", videoId: "nKO8cTM9jrI", reading: "みて" },
      { title: "空と約束", artist: "倉本千奈", videoId: "WxFmsuy4nrM", reading: "そらとやくそく" },
      { title: "がむしゃらに行こう！", artist: "初星学園", videoId: "RVazZ92UGL8", reading: "がむしゃらにいこう" },
      { title: "36℃ U･B･U", artist: "姫崎莉波", videoId: "szxn42peP3M", reading: "さんじゅうろくどゆーびーゆー" },
      { title: "ナイワ", artist: "初星学園", videoId: "XLD6CBji5kY", reading: "ないわ" },
      { title: "Let's GO!! ICHI-NO-NI!!", artist: "初星学園", videoId: "RYMg75Xn6sw", reading: "れっつごーいちのにー" },
      { title: "ミラクルナナウ(ﾟ∀ﾟ)！", artist: "有村麻央・紫雲清夏・篠澤広", videoId: "dp-x87l413o", reading: "みらくるななう" },
      { title: "SUPREMACY", artist: "初星学園", videoId: "9GELzbI-8F4", reading: "すぷれましー" },
      { title: "自己肯定感爆上げ↑↑しゅきしゅきソング", artist: "藤田ことね", videoId: "WCDLyXJgbIo", reading: "じここうていかんばくあげしゅきしゅきそんぐ" },
      { title: "Star-mine", artist: "花海佑芽・秦谷美鈴・十王星南", videoId: "BLkCR5h_Sv4", reading: "すたーまいん" },
      { title: "サンフェーデッド", artist: "篠澤広", videoId: "XLwmEuM0dIw", reading: "さんふぇーでっど" },
      { title: "Love & Joy", artist: "紫雲清夏", videoId: "YzBr_c61TsU", reading: "らぶあんどじょい" },
      { title: "Howling over the World", artist: "初星学園", videoId: "NBJ67a459u8", reading: "はうりんぐおーばーざわーるど" },
      { title: "雨上がりのアイリス", artist: "花海咲季・月村手毬・藤田ことね", videoId: "SPXHpau0jJI", reading: "あめあがりのあいりす" },
      { title: "桜フォトグラフ", artist: "葛城リーリヤ・紫雲清夏・花海咲季", videoId: "CcA49B2t7j4", reading: "さくらふぉとぐらふ" },
      { title: "雪解けに", artist: "有村麻央・月村手毬・倉本千奈", videoId: "ZnUy-qYDhAo", reading: "ゆきどけに" },
      { title: "ツキノカメ", artist: "秦谷美鈴", videoId: "E74wm1P6CPI", reading: "つきのかめ" },
      { title: "ハッピーミルフィーユ", artist: "姫崎莉波・十王星南・篠澤広", videoId: "AON5aAVG3QU", reading: "はっぴーみるふぃーゆ" },
      { title: "White Night! White Wish!", artist: "花海佑芽・藤田ことね・葛城リーリヤ", videoId: "MXWTuX-QC00", reading: "ほわいとないとほわいとうぃっしゅ" },
      { title: "小さな野望", artist: "十王星南", videoId: "UwA_4TafA_g", reading: "ちいさなやぼう" },
      { title: "仮装狂騒曲", artist: "月村手毬・倉本千奈・篠澤広", videoId: "8YNzp2vRS9I", reading: "かそうきょうそうきょく" },
      { title: "The Rolling Riceball", artist: "花海佑芽", videoId: "FL-NhmFGQYw", reading: "ざろーりんぐらいすぼーる" },
      { title: "Fluorite", artist: "有村麻央", videoId: "4AcOcsvGluY", reading: "ふるおらいと" },
      { title: "Wonder Scale", artist: "倉本千奈", videoId: "NkC8ahzYm3k", reading: "わんだーすけーる" },
      { title: "白線", artist: "葛城リーリヤ", videoId: "m4VahiqP9vA", reading: "はくせん" },
      { title: "光景", artist: "篠澤広", videoId: "VJk2etK8I1w", reading: "こうけい" },
      { title: "Tame-Lie-One-Step", artist: "紫雲清夏", videoId: "O0Ylv6GNWMQ", reading: "てーむらいわんすてっぷ" },
      { title: "clumsy trick", artist: "姫崎莉波", videoId: "ND5MsmApfTE", reading: "くらむじーとりっく" },
      { title: "世界一可愛い私", artist: "藤田ことね", videoId: "cHaEJgn4HYc", reading: "せかいいちかわいいわたし" },
      { title: "Luna say maybe", artist: "月村手毬", videoId: "Sq5Dj0U06vQ", reading: "るなせいめいびー" },
      { title: "Fighting My Way", artist: "花海咲季", videoId: "T1GK55fsIhw", reading: "ふぁいてぃんぐまいうぇい" },
      // --- 音源のみ（Hatsuboshi Gakuen - Topic）の追加曲（2026-12-26） ---
      // MVではなく公式の音源動画（Topicチャンネル）。全曲oEmbedで存在確認済み。
      { title: "初", artist: "花海咲季・月村手毬・藤田ことね", videoId: "w-3PTQLwj4w", reading: "はじめ" },
      { title: "アイヴイ", artist: "月村手毬", videoId: "u-YomJhPSN4", reading: "あいゔぃ" },
      { title: "Yellow Big Bang！", artist: "藤田ことね", videoId: "aL7xXuf7g1w", reading: "いえろーびっぐばん" },
      { title: "Boom Boom Pow", artist: "花海咲季", videoId: "hORfx2kCoDI", reading: "ぶーむぶーむぱう" },
      { title: "コントラスト", artist: "篠澤広", videoId: "4a6oeXjh8-E", reading: "こんとらすと" },
      { title: "日々、発見的ステップ！", artist: "倉本千奈", videoId: "scgbx2NKyjY", reading: "ひびはっけんてきすてっぷ" },
      { title: "Feel Jewel Dream", artist: "初星学園", videoId: "Ah6qBoXzqEU", reading: "ふぃーるじゅえるどりーむ" },
      { title: "L.U.V", artist: "姫崎莉波", videoId: "CQ-pxYTwCoI", reading: "えるゆーゔぃ" },
      { title: "カクシタワタシ", artist: "紫雲清夏", videoId: "SqTcK3wLRoo", reading: "かくしたわたし" },
      { title: "極光", artist: "葛城リーリヤ", videoId: "7ANTx8MZp68", reading: "きょっこう" },
      { title: "Our Chant", artist: "十王星南", videoId: "CNPSxUiqcpA", reading: "あわーちゃんと" },
      { title: "メクルメ", artist: "初星学園", videoId: "vG5_bwL7UkI", reading: "めくるめ" },
      { title: "Sweet Magic", artist: "初星学園", videoId: "IsJ973R86Lo", reading: "すうぃーとまじっく" },
    ],
  },
];

// 互換性のため、従来の PRESET_PLAYLIST は J-POP プリセットの曲リストを指します。
const PRESET_PLAYLIST = PRESETS[0].songs;
