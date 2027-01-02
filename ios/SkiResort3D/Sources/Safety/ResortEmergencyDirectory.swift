import Foundation

struct EmergencyContact: Identifiable, Equatable {
    let id: String
    let labelZh: String
    let labelJa: String
    let labelEn: String
    let labelFr: String
    let phone: String

    func localizedLabel(for localeCode: String) -> String {
        switch localeCode {
        case "ja": return labelJa
        case "en": return labelEn
        case "fr": return labelFr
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
            labelFr: "Police du Japon / secours en montagne (110)",
            phone: "110"
        ),
        EmergencyContact(
            id: "jp-fire",
            labelZh: "消防 / 救護車 (119)",
            labelJa: "消防・救急 (119)",
            labelEn: "Fire / Ambulance (119)",
            labelFr: "Pompiers / ambulance au Japon (119)",
            phone: "119"
        ),
    ]

    static let france112 = EmergencyContact(
        id: "fr-112",
        labelZh: "法國緊急電話 / 山難救助 (112)",
        labelJa: "フランス緊急通報・山岳救助 (112)",
        labelEn: "France Emergency / Mountain Rescue (112)",
        labelFr: "Urgences en France / secours en montagne (112)",
        phone: "112"
    )

    /// Numbers published by the two lift companies; each covers its own side of the Vanoise Express.
    static let paradiskiContacts: [EmergencyContact] = [
        EmergencyContact(
            id: "patrol-les-arcs",
            labelZh: "Les Arcs / Peisey-Vallandry 雪道救援",
            labelJa: "レザルク / ペゼ・ヴァランドリ パトロール",
            labelEn: "Les Arcs / Peisey-Vallandry Ski Patrol",
            labelFr: "Secours sur pistes Les Arcs / Peisey-Vallandry",
            phone: "+33479078566"
        ),
        EmergencyContact(
            id: "patrol-la-plagne",
            labelZh: "La Plagne 雪道救援",
            labelJa: "ラ・プラーニュ パトロール",
            labelEn: "La Plagne Ski Patrol",
            labelFr: "Secours sur pistes La Plagne",
            phone: "+33479096760"
        ),
        france112,
    ]

    private static let resortPatrols: [String: EmergencyContact] = [
        "niseko-united": EmergencyContact(
            id: "patrol-niseko",
            labelZh: "二世谷雪場巡邏隊",
            labelJa: "ニセコパトロール",
            labelEn: "Niseko Ski Patrol",
            labelFr: "Secours sur pistes Niseko",
            phone: "0136220109"
        ),
        "hakuba-happo-one": EmergencyContact(
            id: "patrol-happo",
            labelZh: "白馬八方尾根巡邏隊",
            labelJa: "八方尾根パトロール",
            labelEn: "Hakuba Happo-one Patrol",
            labelFr: "Secours sur pistes Hakuba Happo-one",
            phone: "0261722715"
        ),
        "noazawa-onsen": EmergencyContact(
            id: "patrol-nozawa",
            labelZh: "野澤溫泉巡邏隊",
            labelJa: "野沢温泉パトロール",
            labelEn: "Nozawa Onsen Patrol",
            labelFr: "Secours sur pistes Nozawa Onsen",
            phone: "0269853166"
        ),
        "nozawa-onsen": EmergencyContact(
            id: "patrol-nozawa",
            labelZh: "野澤溫泉巡邏隊",
            labelJa: "野沢温泉パトロール",
            labelEn: "Nozawa Onsen Patrol",
            labelFr: "Secours sur pistes Nozawa Onsen",
            phone: "0269853166"
        ),
    ]

    static func contacts(for resortId: String?) -> [EmergencyContact] {
        if resortId == "paradiski" { return paradiskiContacts }
        // No resort open and no position: the rider may be in either country, so show both
        guard let resortId else { return [france112] + standardJapanContacts }
        var list = standardJapanContacts
        if let patrol = resortPatrols[resortId] {
            list.insert(patrol, at: 0)
        }
        return list
    }
}
