import Foundation

enum ArPeakRepository {
    static let iconicJapanPeaks: [ArPeak] = [
        ArPeak(id: "mt-yotei", nameZh: "羊蹄山", nameJa: "羊蹄山", nameEn: "Mt. Yotei", lat: 42.8267, lon: 140.8114, elevationM: 1898),
        ArPeak(id: "mt-asahidake", nameZh: "大雪山旭岳", nameJa: "旭岳", nameEn: "Mt. Asahidake", lat: 43.6636, lon: 142.8542, elevationM: 2291),
        ArPeak(id: "mt-iwaki", nameZh: "岩木山", nameJa: "岩木山", nameEn: "Mt. Iwaki", lat: 40.6558, lon: 140.3028, elevationM: 1625),
        ArPeak(id: "mt-hakkoda", nameZh: "八甲田山", nameJa: "八甲田山", nameEn: "Mt. Hakkoda", lat: 40.6589, lon: 140.8772, elevationM: 1585),
        ArPeak(id: "mt-iwate", nameZh: "岩手山", nameJa: "岩手山", nameEn: "Mt. Iwate", lat: 39.8528, lon: 141.0008, elevationM: 2038),
        ArPeak(id: "mt-zao", nameZh: "藏王山", nameJa: "蔵王山", nameEn: "Mt. Zao", lat: 38.1436, lon: 140.4397, elevationM: 1841),
        ArPeak(id: "mt-bandai", nameZh: "磐梯山", nameJa: "磐梯山", nameEn: "Mt. Bandai", lat: 37.6008, lon: 140.0722, elevationM: 1816),
        ArPeak(id: "mt-myoko", nameZh: "妙高山", nameJa: "妙高山", nameEn: "Mt. Myoko", lat: 36.8914, lon: 138.1136, elevationM: 2454),
        ArPeak(id: "mt-hakuba", nameZh: "白馬岳", nameJa: "白馬岳", nameEn: "Mt. Shirouma", lat: 36.7586, lon: 137.7586, elevationM: 2932),
        ArPeak(id: "mt-goryu", nameZh: "五龍岳", nameJa: "五竜岳", nameEn: "Mt. Goryu", lat: 36.6583, lon: 137.7528, elevationM: 2814),
        ArPeak(id: "mt-fuji", nameZh: "富士山", nameJa: "富士山", nameEn: "Mt. Fuji", lat: 35.3606, lon: 138.7274, elevationM: 3776),
    ]

    /// Summits around Paradiski, from OpenStreetMap (ODbL).
    static let alpinePeaks: [ArPeak] = [
        ArPeak(id: "mont-blanc", nameZh: "勃朗峰", nameJa: "モンブラン", nameEn: "Mont Blanc", lat: 45.8327, lon: 6.8652, elevationM: 4806),
        ArPeak(id: "la-grande-casse", nameZh: "La Grande Casse", nameJa: "La Grande Casse", nameEn: "La Grande Casse", lat: 45.4051, lon: 6.8276, elevationM: 3855),
        ArPeak(id: "mont-pourri", nameZh: "Mont Pourri", nameJa: "Mont Pourri", nameEn: "Mont Pourri", lat: 45.5281, lon: 6.8601, elevationM: 3779),
        ArPeak(id: "grande-motte", nameZh: "Grande Motte", nameJa: "Grande Motte", nameEn: "Grande Motte", lat: 45.4108, lon: 6.8699, elevationM: 3653),
        ArPeak(id: "sommet-de-bellecote", nameZh: "Sommet de Bellecôte", nameJa: "Sommet de Bellecôte", nameEn: "Sommet de Bellecôte", lat: 45.4925, lon: 6.7825, elevationM: 3417),
        ArPeak(id: "aiguille-rouge", nameZh: "Aiguille Rouge", nameJa: "Aiguille Rouge", nameEn: "Aiguille Rouge", lat: 45.5519, lon: 6.8487, elevationM: 3227),
        ArPeak(id: "pierra-menta", nameZh: "Pierra Menta", nameJa: "Pierra Menta", nameEn: "Pierra Menta", lat: 45.6380, lon: 6.6514, elevationM: 2714),
        ArPeak(id: "mont-jovet", nameZh: "Mont Jovet", nameJa: "Mont Jovet", nameEn: "Mont Jovet", lat: 45.4947, lon: 6.6393, elevationM: 2558),
        ArPeak(id: "pointe-mathews", nameZh: "Pointe Mathews", nameJa: "Pointe Mathews", nameEn: "Pointe Mathews", lat: 45.3995, lon: 6.8216, elevationM: 3783),
        ArPeak(id: "aiguille-de-la-grande-sassiere", nameZh: "Aiguille de la Grande Sassière", nameJa: "Aiguille de la Grande Sassière", nameEn: "Aiguille de la Grande Sassière", lat: 45.5050, lon: 6.9998, elevationM: 3747),
        ArPeak(id: "aiguille-de-la-petite-sassiere", nameZh: "Aiguille de la Petite Sassière", nameJa: "Aiguille de la Petite Sassière", nameEn: "Aiguille de la Petite Sassière", lat: 45.5122, lon: 7.0018, elevationM: 3672),
        ArPeak(id: "mont-turia", nameZh: "Mont Turia", nameJa: "Mont Turia", nameEn: "Mont Turia", lat: 45.5328, lon: 6.8607, elevationM: 3646),
        ArPeak(id: "pointe-du-nant-cruet", nameZh: "Pointe du Nant Cruet", nameJa: "Pointe du Nant Cruet", nameEn: "Pointe du Nant Cruet", lat: 45.5278, lon: 6.9959, elevationM: 3605),
        ArPeak(id: "dome-de-l-arpont", nameZh: "Dôme de l'Arpont", nameJa: "Dôme de l'Arpont", nameEn: "Dôme de l'Arpont", lat: 45.3183, lon: 6.7430, elevationM: 3601),
        ArPeak(id: "tsanteleina", nameZh: "Tsanteleina", nameJa: "Tsanteleina", nameEn: "Tsanteleina", lat: 45.4795, lon: 7.0460, elevationM: 3601),
        ArPeak(id: "dome-de-la-sache", nameZh: "Dôme de la Sache", nameJa: "Dôme de la Sache", nameEn: "Dôme de la Sache", lat: 45.5109, lon: 6.8702, elevationM: 3595),
    ]

    static func peaks(from catalog: IOSResortCatalog) -> [ArPeak] {
        var result = iconicJapanPeaks + alpinePeaks
        for resort in catalog.resorts {
            result.append(
                ArPeak(
                    id: "resort-\(resort.id)",
                    nameZh: resort.nameZh,
                    nameJa: resort.nameJa,
                    nameEn: resort.nameEn,
                    lat: resort.lat,
                    lon: resort.lon,
                    elevationM: resort.topEle,
                    source: "pack"
                )
            )
        }
        return result
    }
}
