import Link from "next/link";
import { Header, Footer } from "@/components/site-shell";
import { Icon } from "@/components/icon";
import { LandingPreview } from "@/components/landing-preview";
import "./home.css";
export default function Home() {
  return (
    <>
      <Header />
      <main id="conteudo" className="container home">
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">MENOS CAOS. MAIS FOCO.</p>
            <h1>
              Organize o dia.
              <br />
              Dê espaço ao
              <br />
              que importa<span className="purple">.</span>
            </h1>
            <p className="hero-description">
              Tarefas, prioridades e prazos,
              <br />
              num só lugar.
            </p>
            <Link href="/app" className="btn">
              Comece agora <Icon name="arrow" size={18} />
            </Link>
            <span className="hero-caption">
              Gratuito. Simples. Ao seu ritmo.
            </span>
          </div>
          <div className="hero-visual">
            <span className="orbit orbit-one" />
            <span className="orbit orbit-two" />
            <LandingPreview />
          </div>
        </section>
        <section
          id="produto"
          className="features"
          aria-label="O que pode fazer com a Orbi"
        >
          <article className="feature-card">
            <Icon name="layers" size={30} />
            <h2>Tudo no seu lugar</h2>
            <p>
              Agrupe tarefas por categorias e acompanhe o estado de cada uma.
            </p>
            <div className="feature-illustration">
              <span className="tag work">Trabalho</span>
              <span className="tag study">Estudos</span>
              <span className="tag personal">Pessoal</span>
            </div>
          </article>
          <article className="feature-card">
            <Icon name="list" size={30} />
            <h2>Saiba o que vem primeiro</h2>
            <p>
              Defina prioridades e concentre-se no que precisa da sua atenção.
            </p>
            <div className="feature-illustration">
              <span className="tag high">
                <i />
                Alta
              </span>
              <span className="tag medium">
                <i />
                Média
              </span>
              <span className="tag low">
                <i />
                Baixa
              </span>
            </div>
          </article>
          <article className="feature-card">
            <Icon name="calendar" size={30} />
            <h2>Prazos sempre à vista</h2>
            <p>
              Veja as datas-limite no calendário e planeie os próximos dias.
            </p>
            <div className="feature-illustration mini-week">
              {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((x, i) => (
                <div key={x}>
                  <span>{x}</span>
                  <b className={i === 2 ? "today" : ""}>{14 + i}</b>
                </div>
              ))}
            </div>
          </article>
        </section>
        <section id="utilizacao" className="steps" aria-label="Como utilizar">
          <article>
            <div>
              <span>01</span>
              <Icon name="edit" size={27} />
            </div>
            <h2>Crie uma tarefa</h2>
            <p>Dê-lhe um nome e escolha uma categoria.</p>
          </article>
          <article>
            <div>
              <span>02</span>
              <Icon name="calendar" size={27} />
            </div>
            <h2>Organize o seu dia</h2>
            <p>Defina a prioridade e a data-limite.</p>
          </article>
          <article>
            <div>
              <span>03</span>
              <Icon name="chart" size={27} />
            </div>
            <h2>Veja o seu progresso</h2>
            <p>Atualize o estado e acompanhe o que já concluiu.</p>
          </article>
          <article className="step-cta">
            <h2>
              Mais organização.
              <br />
              Mais tranquilidade.
            </h2>
            <p>Comece a planear com a Orbi.</p>
            <Link href="/registar" className="btn small">
              Registar <Icon name="arrow" size={16} />
            </Link>
          </article>
        </section>
        <section id="perguntas" className="faq">
          <div>
            <p className="eyebrow">SEM COMPLICAÇÕES</p>
            <h2>
              Alguma coisa
              <br />
              por esclarecer?
            </h2>
            <p>A organização começa com clareza.</p>
          </div>
          <div className="faq-items">
            {[
              [
                "O que posso fazer com a Orbi?",
                "Criar, editar e concluir tarefas, organizá-las por categoria e prioridade, definir prazos e consultar o calendário. A pesquisa e os filtros ajudam a encontrar o que precisa.",
              ],
              [
                "Preciso de criar uma conta?",
                "Pode começar já, sem conta. As tarefas ficam guardadas neste navegador. Uma conta permite guardar os dados na Orbi e continuar noutro dispositivo.",
              ],
              [
                "As tarefas aparecem noutro dispositivo?",
                "As tarefas locais ficam apenas no navegador onde foram criadas. Com uma conta e a sincronização ativa, pode continuar no computador ou no telemóvel. Pode importar as tarefas locais depois de entrar.",
              ],
              [
                "Posso usar no telemóvel?",
                "Sim. A interface adapta-se ao telemóvel, tablet e computador, sem precisar de instalar uma aplicação.",
              ],
            ].map(([q, a], i) => (
              <details key={q} open={i === 0}>
                <summary>
                  {q}
                  <span>+</span>
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
        <aside className="closing-line">
          <span className="status-dot" />
          Uma coisa de cada vez. Comece pela próxima.
          <Link href="/app">
            Abrir a Orbi <Icon name="arrow" size={16} />
          </Link>
        </aside>
      </main>
      <Footer />
    </>
  );
}
