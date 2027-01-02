package app.skiresort3d

import app.skiresort3d.data.team.TeamAvatar
import app.skiresort3d.data.team.TeamInfo
import app.skiresort3d.data.team.TeamMember
import app.skiresort3d.ui.team.mapTeamJson
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class MapTeamListTest {
    @Test
    fun `the map lists everyone but me, also without a position`() {
        val team = TeamInfo(
            id = "t",
            name = "Les Arcs",
            inviteCode = "TEAM22",
            captainUid = "me",
            members = listOf(
                TeamMember("me", "Eric", "#0284c7"),
                TeamMember("a", "Ann", "#7c3aed"),
                TeamMember("b", "Ben", "#e11d48", isSos = true),
            ),
        )
        val sent = JSONObject(mapTeamJson(team, "me", mapOf("a" to TeamAvatar("🐻", null))))
        val members = sent.getJSONArray("members")
        assertEquals("Les Arcs", sent.getString("name"))
        assertEquals(listOf("Ann", "Ben"), List(members.length()) { members.getJSONObject(it).getString("name") })
        assertEquals("🐻", members.getJSONObject(0).getString("avatar"))
        assertFalse(members.getJSONObject(1).has("avatar"))
        assertTrue(members.getJSONObject(1).getBoolean("sos"))
    }
}
