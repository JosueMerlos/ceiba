module Api
  module Platform
    # Base of the operator's API (back-office host). Unrelated to Api::BaseController, which requires a membership: what
    # staff may do is decided here, and every failure outside auth/* looks like a route that does not exist.
    class BaseController < ActionController::API
      include ErrorHandling
      include RequestMetadata
      include TypedParams
      include ::Backoffice::Authentication
    end
  end
end
