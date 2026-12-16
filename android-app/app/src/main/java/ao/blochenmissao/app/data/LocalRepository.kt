package ao.blochenmissao.app.data

import android.content.Context
import ao.blochenmissao.app.model.AppPersistedState
import ao.blochenmissao.app.model.Mission
import ao.blochenmissao.app.model.MissionCategory
import ao.blochenmissao.app.model.MissionProof
import ao.blochenmissao.app.model.PredictionMarket
import ao.blochenmissao.app.model.ProbPoint
import ao.blochenmissao.app.model.ProofStatus
import ao.blochenmissao.app.model.TransactionType
import ao.blochenmissao.app.model.UserProfile
import ao.blochenmissao.app.model.WalletTransaction
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

class LocalRepository(context: Context) {
    private val prefs = context.getSharedPreferences("blochenmissao_prefs", Context.MODE_PRIVATE)
    private val json = Json {
        ignoreUnknownKeys = true
        prettyPrint = false
    }

    fun loadState(): AppPersistedState {
        val raw = prefs.getString(KEY_STATE, null)
        if (raw.isNullOrBlank()) {
            val initial = createInitialState()
            saveState(initial)
            return initial
        }
        return try {
            val decoded = json.decodeFromString<AppPersistedState>(raw)
            if (decoded.missions.isEmpty()) createInitialState() else decoded
        } catch (_: Exception) {
            createInitialState()
        }
    }

    fun saveState(state: AppPersistedState) {
        prefs.edit().putString(KEY_STATE, json.encodeToString(state)).apply()
    }

    private fun createInitialState(): AppPersistedState {
        val now = System.currentTimeMillis()
        val hour = 3_600_000L
        return AppPersistedState(
            user = UserProfile(),
            walletBalanceKz = 50_000L,
            escrowLockedKz = 0L,
            missions = seedMissions(now, hour),
            proofs = listOf(
                MissionProof(
                    id = "prf-demo-1",
                    missionId = "m-07",
                    missionTitle = "Registo em flagrante de infrações e irregularidades no trânsito",
                    participantId = "usr-mateus",
                    participantName = "Mateus Kiala",
                    evidenceSummary = "Vídeo gravado na Marginal de Luanda — viatura em contramão às 14:22.",
                    submittedAtMillis = now - 2 * hour,
                    status = ProofStatus.APPROVED,
                    grossAmountKz = 5_000L,
                    feeRetainedKz = 250L,
                    netPaidKz = 4_750L
                )
            ),
            markets = seedMarkets(now, hour),
            positions = emptyList(),
            transactions = listOf(
                WalletTransaction(
                    id = "tx-welcome",
                    type = TransactionType.DEPOSIT,
                    title = "Saldo Inicial de Demonstração",
                    amountKz = 50_000L,
                    feeKz = 0L,
                    timestampMillis = now - 24 * hour,
                    methodLabel = "Carteira Blochen"
                )
            )
        )
    }

    private fun seedMissions(now: Long, hour: Long): List<Mission> = listOf(
        Mission(
            id = "m-01",
            title = "Pintar de verde a cabeça da estátua do Dr. António Agostinho Neto",
            category = MissionCategory.DESAFIOS_URBANOS,
            description = "Executar intervenção artística temporária com tinta ecológica lavável na réplica/monumento designado e registar a transformação completa.",
            verificationRules = "Vídeo contínuo em HD mostrando o antes, a aplicação com tinta biodegradável verde e o resultado final em Luanda.",
            rewardPerSlotKz = 25_000L,
            totalSlots = 1,
            remainingSlots = 1,
            creatorId = "sys-luanda",
            creatorName = "Colectivo Kilamba",
            locationLabel = "Praia do Bispo, Luanda",
            createdAtMillis = now - 16 * hour
        ),
        Mission(
            id = "m-02",
            title = "Pintar de azul a água do monumento/chafariz",
            category = MissionCategory.DESAFIOS_URBANOS,
            description = "Adicionar corante alimentar azul seguro ao chafariz indicado durante o horário diurno para ação visual urbana.",
            verificationRules = "Vídeo sem cortes de 30s provando corante atóxico e mudança de tonalidade.",
            rewardPerSlotKz = 20_000L,
            totalSlots = 1,
            remainingSlots = 1,
            creatorId = "sys-luanda",
            creatorName = "Colectivo Kilamba",
            locationLabel = "Largo do Ambiente, Luanda",
            createdAtMillis = now - 15 * hour
        ),
        Mission(
            id = "m-03",
            title = "Bug Bounty Guichê — Identificar falha na base de dados e reportar oficialmente",
            category = MissionCategory.BUG_BOUNTY,
            description = "Auditoria ética para detetar vulnerabilidades na base de dados do Guichê e submeter relatório técnico oficial.",
            verificationRules = "Relatório PoC completo; pagamento condicionado à validação oficial da equipa técnica.",
            rewardPerSlotKz = 150_000L,
            totalSlots = 2,
            remainingSlots = 2,
            creatorId = "sys-sec",
            creatorName = "Guichê SecOps",
            locationLabel = "Remoto · Angola",
            createdAtMillis = now - 14 * hour
        ),
        Mission(
            id = "m-04",
            title = "Caminhada de resistência do Primeiro de Maio até à Mutamba",
            category = MissionCategory.DESAFIOS_URBANOS,
            description = "Completar o percurso completo a pé desde a Praça 1.º de Maio até ao Largo da Mutamba.",
            verificationRules = "Vídeo contínuo sem cortes + registo GPS completo do trajeto.",
            rewardPerSlotKz = 10_000L,
            totalSlots = 5,
            remainingSlots = 5,
            creatorId = "sys-urbano",
            creatorName = "Luanda Runners",
            locationLabel = "1.º de Maio → Mutamba",
            createdAtMillis = now - 13 * hour
        ),
        Mission(
            id = "m-05",
            title = "Desafio romântico: Pedir permissão e beijar uma agente da polícia",
            category = MissionCategory.DESAFIOS_URBANOS,
            description = "Abordagem respeitosa solicitando consentimento prévio explícito para o desafio romântico.",
            verificationRules = "Interação consensual registada em vídeo com áudio claro confirmando permissão.",
            rewardPerSlotKz = 50_000L,
            totalSlots = 1,
            remainingSlots = 1,
            creatorId = "sys-urbano",
            creatorName = "Desafios AO",
            locationLabel = "Baixa de Luanda",
            createdAtMillis = now - 12 * hour
        ),
        Mission(
            id = "m-06",
            title = "Fiscalização Cívica: Registar em vídeo 10 casos de má conduta/corrupção policial",
            category = MissionCategory.FISCALIZACAO_CIVICA,
            description = "Documentar 10 ocorrências verificáveis de má conduta ou corrupção na via pública.",
            verificationRules = "Compilação de 10 clips com data, hora e local em Luanda.",
            rewardPerSlotKz = 80_000L,
            totalSlots = 3,
            remainingSlots = 3,
            creatorId = "sys-civico",
            creatorName = "Observatório Cívico AO",
            locationLabel = "Luanda Metropolitana",
            createdAtMillis = now - 11 * hour
        ),
        Mission(
            id = "m-07",
            title = "Registo em flagrante de infrações e irregularidades no trânsito",
            category = MissionCategory.FISCALIZACAO_CIVICA,
            description = "Capturar manobras perigosas, contramão ou irregularidades viárias.",
            verificationRules = "Foto ou vídeo nítido com matrícula, local e data do dia.",
            rewardPerSlotKz = 5_000L,
            totalSlots = 10,
            remainingSlots = 10,
            creatorId = "sys-civico",
            creatorName = "Trânsito Seguro AO",
            locationLabel = "Via Expressa / Marginal",
            createdAtMillis = now - 10 * hour
        ),
        Mission(
            id = "m-08",
            title = "Crónicas do Bairro: Documentar 5 casos de traição/conflitos amorosos no bairro",
            category = MissionCategory.SERVICOS_GERAIS,
            description = "Mini-reportagem comunitária sobre 5 histórias reais nos bairros.",
            verificationRules = "Consentimento ou anonimização integral de rostos e vozes.",
            rewardPerSlotKz = 15_000L,
            totalSlots = 4,
            remainingSlots = 4,
            creatorId = "sys-cronicas",
            creatorName = "Rádio Kamba Digital",
            locationLabel = "Cazenga / Viana / Maianga",
            createdAtMillis = now - 9 * hour
        ),
        Mission(
            id = "m-09",
            title = "Bug Bounty Kwanzabet — Encontrar e reportar falha técnica",
            category = MissionCategory.BUG_BOUNTY,
            description = "Identificar falhas lógicas ou de segurança nos fluxos da plataforma Kwanzabet.",
            verificationRules = "Submissão técnica reproduzível sem exploração destrutiva.",
            rewardPerSlotKz = 100_000L,
            totalSlots = 2,
            remainingSlots = 2,
            creatorId = "sys-sec",
            creatorName = "Kwanzabet Security",
            locationLabel = "Remoto · Bug Bounty",
            createdAtMillis = now - 8 * hour
        ),
        Mission(
            id = "m-10",
            title = "Bug Bounty PayPay — Encontrar e reportar falha na aplicação",
            category = MissionCategory.BUG_BOUNTY,
            description = "Analisar endpoints móveis e fluxos de pagamento da aplicação PayPay.",
            verificationRules = "Relatório PoC detalhado com impacto e correção sugerida.",
            rewardPerSlotKz = 120_000L,
            totalSlots = 2,
            remainingSlots = 2,
            creatorId = "sys-sec",
            creatorName = "PayPay Tech Team",
            locationLabel = "Remoto · App Móvel",
            createdAtMillis = now - 7 * hour
        ),
        Mission(
            id = "m-11",
            title = "Embaixador BlochenMissao: Convidar 10 pessoas que criem 1 missão cada",
            category = MissionCategory.MARKETING_REDES,
            description = "Trazer 10 novos criadores ativos para a plataforma BlochenMissao.",
            verificationRules = "Lista dos 10 utilizadores e comprovativo da missão publicada por cada um.",
            rewardPerSlotKz = 15_000L,
            totalSlots = 20,
            remainingSlots = 20,
            creatorId = "sys-growth",
            creatorName = "BlochenMissao Growth",
            locationLabel = "Todo o País",
            createdAtMillis = now - 6 * hour
        ),
        Mission(
            id = "m-12",
            title = "Criador Viral TikTok: Publicar 10 vídeos sobre a BlochenMissao com +10.000 visualizações cada",
            category = MissionCategory.MARKETING_REDES,
            description = "Criar 10 vídeos curtos demonstrando missões e mercados preditivos da BlochenMissao.",
            verificationRules = "10 links públicos no TikTok com estatísticas orgânicas (+10K views cada).",
            rewardPerSlotKz = 75_000L,
            totalSlots = 10,
            remainingSlots = 10,
            creatorId = "sys-growth",
            creatorName = "BlochenMissao Media",
            locationLabel = "TikTok · Angola",
            createdAtMillis = now - 5 * hour
        ),
        Mission(
            id = "m-13",
            title = "Tráfego Pago: Criar 10 anúncios/links patrocinados da BlochenMissao (mínimo 1 USD cada — ganha 2 USD por cada 1 USD investido)",
            category = MissionCategory.MARKETING_REDES,
            description = "Configurar 10 campanhas patrocinadas com investimento mínimo de 1 USD por anúncio.",
            verificationRules = "Fatura Meta/TikTok Ads e métricas dos 10 anúncios ativos.",
            rewardPerSlotKz = 20_000L,
            totalSlots = 15,
            remainingSlots = 15,
            creatorId = "sys-growth",
            creatorName = "BlochenMissao Ads",
            locationLabel = "Meta / TikTok Ads",
            createdAtMillis = now - 4 * hour
        ),
        Mission(
            id = "m-14",
            title = "Alerta de Segurança Comunitária: Gravar e mapear zonas de assaltos em tempo real",
            category = MissionCategory.FISCALIZACAO_CIVICA,
            description = "Mapear pontos críticos de insegurança para alerta preventivo comunitário.",
            verificationRules = "Registo geolocalizado com horário de risco e validação visual segura.",
            rewardPerSlotKz = 4_000L,
            totalSlots = 20,
            remainingSlots = 20,
            creatorId = "sys-civico",
            creatorName = "Rede Segura Luanda",
            locationLabel = "Viana / Benfica / Sambizanga",
            createdAtMillis = now - 3 * hour
        ),
        Mission(
            id = "m-15",
            title = "Voz do Cidadão: Registar abusos de autoridade ou atendimento público",
            category = MissionCategory.FISCALIZACAO_CIVICA,
            description = "Documentar falhas graves de atendimento público ou abuso de autoridade.",
            verificationRules = "Áudio/vídeo nítido indicando instituição, data e hora.",
            rewardPerSlotKz = 6_000L,
            totalSlots = 15,
            remainingSlots = 15,
            creatorId = "sys-civico",
            creatorName = "Voz Cívica AO",
            locationLabel = "Luanda & Províncias",
            createdAtMillis = now - 2 * hour
        ),
        Mission(
            id = "m-16",
            title = "Retrato do País: Documentar dificuldades sociais e falta de infraestruturas nos bairros",
            category = MissionCategory.FISCALIZACAO_CIVICA,
            description = "Registar problemas estruturais urgentes (água, luz, estradas ou saneamento).",
            verificationRules = "3 fotos + vídeo de 20s identificando o bairro e o problema (água, luz, estradas ou saneamento).",
            rewardPerSlotKz = 3_500L,
            totalSlots = 25,
            remainingSlots = 25,
            creatorId = "sys-civico",
            creatorName = "Observatório Urbano",
            locationLabel = "Bairros de Angola",
            createdAtMillis = now - 1 * hour
        )
    )

    private fun seedMarkets(now: Long, hour: Long): List<PredictionMarket> = listOf(
        PredictionMarket(
            id = "mkt-angola-2027",
            question = "Quem vai ganhar as Eleições Gerais de Angola em 2027?",
            optionALabel = "UNITA",
            optionBLabel = "MPLA",
            closingDate = "31 Ago 2027",
            poolA = 520_000.0,
            poolB = 480_000.0,
            totalLiquidityKz = 1_000_000L,
            totalVolumeKz = 2_450_000L,
            creatorId = "sys-oracle",
            history = listOf(
                ProbPoint(now - 72 * hour, 0.45),
                ProbPoint(now - 48 * hour, 0.47),
                ProbPoint(now - 24 * hour, 0.49),
                ProbPoint(now, 0.48)
            )
        )
    )

    companion object {
        private const val KEY_STATE = "blochen_app_state_v1"
    }
}
