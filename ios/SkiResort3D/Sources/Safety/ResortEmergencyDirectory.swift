import Foundation

struct EmergencyContact: Identifiable, Equatable {
    let id: String
    let labelZh: String
    let labelJa: String
    let labelEn: String
    let phone: String

    func localizedLabel(for localeCode: String) -> String {
        switch localeCode {
        case "ja": return labelJa
        case "en": return labelEn
        default: return labelZh
        }
    }
}

enum ResortEmergencyDirectory {
    static let standardJapanContacts: [EmergencyContact] = [
        EmergencyContact(
            id: "jp-police",
            labelZh: "日本警察 / 山難救助 (110)",
            labelJa: "警察・山岳救助 (110)",
            labelEn: "Japan Police / Mountain Rescue (110)",
            phone: "110"
        ),
        EmergencyContact(
            id: "jp-fire",
            labelZh: "消防 / 救護車 (119)",
            labelJa: "消防・救急 (119)",
            labelEn: "Fire / Ambulance (119)",
            phone: "119"
        ),
    ]

    static let france112 = EmergencyContact(
        id: "fr-112",
        labelZh: "法國緊急電話 / 山難救助 (112)",
        labelJa: "フランス緊急通報・山岳救助 (112)",
        labelEn: "France Emergency / Mountain Rescue (112)",
        phone: "112"
    )

    /// France, and the Swiss side of Portes du Soleil: 112 reaches every rescue service. The further
    /// numbers are the ones the lift companies publish, each for its own side. Every French resort
    /// belongs here, also without a number of its own, or it would show the Japanese ones.
    private static let frenchPatrols: [String: [(area: String, phone: String)]] = [
        "paradiski": [
            ("Les Arcs / Peisey-Vallandry", "+33479078566"),
            ("La Plagne", "+33479096760"),
        ],
        "trois-vallees": [
            ("Courchevel", "+33479089900"),
            ("Méribel", "+33479086532"),
            ("Les Menuires / Saint-Martin", "+33479006447"),
            ("Val Thorens", "+33479000180"),
        ],
        "tignes-val-disere": [
            ("Tignes", "+33479063200"),
            ("Val d'Isère", "+33479060210"),
        ],
        "portes-du-soleil": [
            ("Avoriaz", "+33450741113"),
            ("Morzine", "+33450798455"),
            ("Les Gets", "+33450797222"),
            ("Châtel", "+33450733599"),
        ],
        "chamonix": [],
        "grand-massif": [
            ("Flaine", "+33450908058"),
            ("Les Carroz", "+33450900042"),
            ("Morillon / Samoëns / Sixt", "+33450344205"),
        ],
        "alpe-dhuez": [("Alpe d'Huez", "+33476803738")],
        "les-2-alpes": [("Les 2 Alpes", "+33476797502")],
        "serre-chevalier": [("Serre Chevalier", "+33492255565")],
    ]

    private static let resortPatrols: [String: EmergencyContact] = [
        "niseko-united": EmergencyContact(
            id: "patrol-niseko",
            labelZh: "二世谷雪場巡邏隊",
            labelJa: "ニセコパトロール",
            labelEn: "Niseko Ski Patrol",
            phone: "0136220109"
        ),
        "hakuba-happo-one": EmergencyContact(
            id: "patrol-happo",
            labelZh: "白馬八方尾根巡邏隊",
            labelJa: "八方尾根パトロール",
            labelEn: "Hakuba Happo-one Patrol",
            phone: "0261722715"
        ),
        "noazawa-onsen": EmergencyContact(
            id: "patrol-nozawa",
            labelZh: "野澤溫泉巡邏隊",
            labelJa: "野沢温泉パトロール",
            labelEn: "Nozawa Onsen Patrol",
            phone: "0269853166"
        ),
        "nozawa-onsen": EmergencyContact(
            id: "patrol-nozawa",
            labelZh: "野澤溫泉巡邏隊",
            labelJa: "野沢温泉パトロール",
            labelEn: "Nozawa Onsen Patrol",
            phone: "0269853166"
        ),
    ]

    static func contacts(for resortId: String?) -> [EmergencyContact] {
        if let patrols = resortId.flatMap({ frenchPatrols[$0] }) {
            return patrols.map { patrol in
                EmergencyContact(
                    id: "patrol-\(patrol.phone)",
                    labelZh: "\(patrol.area) 雪道救援",
                    labelJa: "\(patrol.area) パトロール",
                    labelEn: "\(patrol.area) Ski Patrol",
                    phone: patrol.phone
                )
            } + [france112]
        }
        // No resort open and no position: the rider may be in either country, so show both
        guard let resortId else { return [france112] + standardJapanContacts }
        var list = standardJapanContacts
        if let patrol = resortPatrols[resortId] {
            list.insert(patrol, at: 0)
        }
        return list
    }
}
