require "rails_helper"

RSpec.describe Observability::JsonLogFormatter do
  subject(:formatter) { described_class.new }

  let(:time) { Time.utc(2026, 11, 9, 12, 30, 15, 123_000) }

  def line(message, severity: "INFO") = JSON.parse(formatter.call(severity, time, nil, message))

  it "emite UNA línea JSON terminada en salto de línea" do
    output = formatter.call("INFO", time, nil, "hola")

    expect(output).to end_with("\n")
    expect(output.chomp).not_to include("\n")
  end

  it "un texto sale como msg, con ts en ISO 8601 (UTC, milisegundos) y level" do
    expect(line("hola")).to eq("ts" => "2026-11-09T12:30:15.123Z", "level" => "INFO", "msg" => "hola")
  end

  it "un Hash (la línea de lograge) se aplana en la raíz" do
    expect(line({ method: "GET", status: 200 }, severity: "WARN")).to include("level" => "WARN", "method" => "GET", "status" => 200)
  end

  it "oculta el token de un enlace firmado en la ruta de la línea de lograge y en un texto", :aggregate_failures do
    token = "abcDEF123_-abcDEF123_-abcDEF123_-abcDEF123"

    expect(line({ method: "POST", path: "/api/public/v1/c/rosa/manage/#{token}/cancellation" })["path"])
      .to eq("/api/public/v1/c/rosa/manage/[FILTERED]/cancellation")
    expect(line("Started GET /api/public/v1/c/rosa/manage/#{token}")["msg"]).not_to include(token)
  end

  it "una excepción sale con su clase y mensaje" do
    expect(line(RuntimeError.new("boom"))["msg"]).to eq("RuntimeError: boom")
  end

  it "conserva las etiquetas (tagged) como lista" do
    formatter.tagged("job") { expect(line("hola")["tags"]).to eq([ "job" ]) }
  end

  it "una línea multilínea sigue siendo UNA línea JSON (el salto va escapado)" do
    expect(formatter.call("ERROR", time, nil, "a\nb").lines.size).to eq(1)
  end

  it "dentro de un job de Sidekiq añade jid, job_class y organization_id a CUALQUIER línea del logger de Rails" do
    Sidekiq::Context.with(jid: "abc123", class: "Events::DeliverJob", organization_id: "org-1") do
      expect(line("hola")).to include("jid" => "abc123", "job_class" => "Events::DeliverJob", "organization_id" => "org-1")
    end
  end

  it "fuera de un job no añade campos de job" do
    expect(line("hola").keys).to eq(%w[ts level msg])
  end
end
