FactoryBot.define do
  factory :api_key, class: "Access::ApiKey" do
    organization { ActsAsTenant.current_tenant }
    name { "Sitio web" }
    token_digest { SecureRandom.hex(32) }
    prefix { "cb_live_#{SecureRandom.alphanumeric(8)}" }
    scopes { [ "read:appointments" ] }
    created_by_user_id { create(:user).id }
  end
end
